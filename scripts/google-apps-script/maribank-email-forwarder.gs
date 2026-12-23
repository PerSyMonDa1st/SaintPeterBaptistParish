/**
 * SPBP — MariBank Email Alert Forwarder (Google Apps Script)
 *
 * Script Properties required:
 *   WEBHOOK_URL    = https://your-domain.vercel.app/api/webhooks/bank-email
 *   WEBHOOK_SECRET = <same 16+ char secret as BANK_EMAIL_WEBHOOK_SECRET>
 *
 * Optional Script Properties:
 *   SENDER_EMAIL    = alerts@maribank.com.ph
 *   PROCESSED_LABEL = SPBP-Processed
 */

var INCOMING_PHRASE_QUERY_ =
  '("You have received a fund transfer to your account" OR "You have received a funds transfer to your account")';
var INCOMING_BODY_RE_ = /you have received a funds? transfer to your account/i;

function getConfig_() {
  var props = PropertiesService.getScriptProperties();
  var webhookUrl = (props.getProperty("WEBHOOK_URL") || "").trim();
  var webhookSecret = (props.getProperty("WEBHOOK_SECRET") || "").trim();
  if (!webhookUrl || !webhookSecret) {
    throw new Error("Missing WEBHOOK_URL or WEBHOOK_SECRET in Script Properties.");
  }
  return {
    webhookUrl: webhookUrl,
    webhookSecret: webhookSecret,
    senderEmail: (props.getProperty("SENDER_EMAIL") || "alerts@maribank.com.ph").trim(),
    processedLabel: (props.getProperty("PROCESSED_LABEL") || "SPBP-Processed").trim(),
  };
}

function getOrCreateLabel_(name) {
  return GmailApp.getUserLabelByName(name) || GmailApp.createLabel(name);
}

function extractHeadersFromRaw_(rawContent) {
  var headerEnd = rawContent.search(/\r?\n\r?\n/);
  var headerBlock = headerEnd >= 0 ? rawContent.slice(0, headerEnd) : rawContent;
  var unfolded = headerBlock.replace(/\r?\n[ \t]+/g, " ");
  var lines = unfolded.split(/\r?\n/);

  var messageId = "";
  var authResults = "";
  for (var i = 0; i < lines.length; i++) {
    var line = lines[i];
    if (!messageId && /^message-id:/i.test(line)) {
      messageId = line.replace(/^message-id:\s*/i, "").trim();
    } else if (!authResults && /^authentication-results:/i.test(line)) {
      var candidate = line.replace(/^authentication-results:\s*/i, "").trim();
      if (/^(?:mx\.)?google\.com(?:\s|;|$)/i.test(candidate)) {
        authResults = candidate;
      }
    }
  }
  return {
    messageId: messageId,
    authResults: authResults,
  };
}

function signHmacSha256Hex_(message, secret) {
  var sigBytes = Utilities.computeHmacSha256Signature(
    message,
    secret,
    Utilities.Charset.UTF_8
  );
  var hex = "";
  for (var i = 0; i < sigBytes.length; i++) {
    var v = sigBytes[i];
    if (v < 0) v += 256;
    hex += (v < 16 ? "0" : "") + v.toString(16);
  }
  return hex;
}

function sendToSpbpWebhook_(msg, cfg) {
  var raw = msg.getRawContent();
  var headers = extractHeadersFromRaw_(raw);
  var messageId = headers.messageId || ("gmail-" + msg.getId());

  var payloadObj = {
    provider: "MARIBANK",
    messageId: messageId,
    from: msg.getFrom(),
    subject: msg.getSubject(),
    authResults: headers.authResults || null,
    bodyText: msg.getPlainBody() || msg.getBody() || "",
    receivedAt: msg.getDate().toISOString(),
  };

  var rawBody = JSON.stringify(payloadObj);
  var timestampSec = String(Math.floor(Date.now() / 1000));
  var sigHex = signHmacSha256Hex_(timestampSec + "." + rawBody, cfg.webhookSecret);

  var res = UrlFetchApp.fetch(cfg.webhookUrl, {
    method: "post",
    contentType: "application/json",
    payload: rawBody,
    muteHttpExceptions: true,
    headers: {
      "X-Bank-Email-Timestamp": timestampSec,
      "X-Bank-Email-Signature": "sha256=" + sigHex,
    },
  });

  var code = res.getResponseCode();
  var text = res.getContentText();
  if (code !== 200) {
    throw new Error("Webhook HTTP " + code + ": " + text);
  }
  return JSON.parse(text);
}

function forwardMariBankEmails() {
  var cfg = getConfig_();
  var label = getOrCreateLabel_(cfg.processedLabel);
  var query = "from:" + cfg.senderEmail + " " + INCOMING_PHRASE_QUERY_ + " newer_than:2d";

  var threads = GmailApp.search(query, 0, 20);
  if (!threads.length) return;

  var props = PropertiesService.getScriptProperties();
  var sentIdsJson = props.getProperty("SENT_GMAIL_IDS") || "[]";
  var sentIds = [];
  try {
    sentIds = JSON.parse(sentIdsJson);
  } catch (e) {
    sentIds = [];
  }
  var sentSet = {};
  for (var s = 0; s < sentIds.length; s++) {
    sentSet[sentIds[s]] = true;
  }

  for (var t = 0; t < threads.length; t++) {
    var thread = threads[t];
    var msgs = thread.getMessages();
    var allSucceeded = true;

    for (var m = 0; m < msgs.length; m++) {
      var msg = msgs[m];
      var gmailId = msg.getId();
      if (sentSet[gmailId]) continue;

      var bodyText = msg.getPlainBody() || msg.getBody() || "";
      if (!INCOMING_BODY_RE_.test(bodyText)) {
        continue;
      }

      try {
        var result = sendToSpbpWebhook_(msg, cfg);
        Logger.log("Processed " + gmailId + ": " + JSON.stringify(result));
        sentSet[gmailId] = true;
        sentIds.push(gmailId);
      } catch (err) {
        allSucceeded = false;
        Logger.log("Failed " + gmailId + ": " + err);
      }
    }

    if (allSucceeded) {
      thread.addLabel(label);
    }
  }

  if (sentIds.length > 500) {
    sentIds = sentIds.slice(sentIds.length - 500);
  }
  props.setProperty("SENT_GMAIL_IDS", JSON.stringify(sentIds));
}

function setupOneMinuteTrigger() {
  var existing = ScriptApp.getProjectTriggers();
  for (var i = 0; i < existing.length; i++) {
    if (existing[i].getHandlerFunction() === "forwardMariBankEmails") {
      ScriptApp.deleteTrigger(existing[i]);
    }
  }
  ScriptApp.newTrigger("forwardMariBankEmails").timeBased().everyMinutes(1).create();
  Logger.log("1-minute trigger created for forwardMariBankEmails.");
}

function testLatestMariBankEmail() {
  var cfg = getConfig_();
  var query = "from:" + cfg.senderEmail + " " + INCOMING_PHRASE_QUERY_;
  var threads = GmailApp.search(query, 0, 1);
  if (!threads.length) {
    Logger.log("No matching MariBank incoming alert found.");
    return;
  }
  var msgs = threads[0].getMessages();
  var latest = msgs[msgs.length - 1];
  for (var i = msgs.length - 1; i >= 0; i--) {
    var bodyText = msgs[i].getPlainBody() || msgs[i].getBody() || "";
    if (INCOMING_BODY_RE_.test(bodyText)) {
      latest = msgs[i];
      break;
    }
  }
  var result = sendToSpbpWebhook_(latest, cfg);
  Logger.log("Test webhook response: " + JSON.stringify(result));
}

function reprocessRecentMariBankEmails() {
  var cfg = getConfig_();
  var label = getOrCreateLabel_(cfg.processedLabel);
  var query = "from:" + cfg.senderEmail + " " + INCOMING_PHRASE_QUERY_ + " newer_than:2d";

  var threads = GmailApp.search(query, 0, 20);
  if (!threads.length) {
    Logger.log("No recent MariBank incoming alerts found in the last 2 days.");
    return;
  }

  var props = PropertiesService.getScriptProperties();
  var sentIdsJson = props.getProperty("SENT_GMAIL_IDS") || "[]";
  var sentIds = [];
  try {
    sentIds = JSON.parse(sentIdsJson);
  } catch (e) {
    sentIds = [];
  }
  var sentSet = {};
  for (var s = 0; s < sentIds.length; s++) {
    sentSet[sentIds[s]] = true;
  }

  for (var t = 0; t < threads.length; t++) {
    var thread = threads[t];
    var msgs = thread.getMessages();
    var allSucceeded = true;

    for (var m = 0; m < msgs.length; m++) {
      var msg = msgs[m];
      var gmailId = msg.getId();
      var bodyText = msg.getPlainBody() || msg.getBody() || "";
      if (!INCOMING_BODY_RE_.test(bodyText)) {
        continue;
      }

      try {
        var result = sendToSpbpWebhook_(msg, cfg);
        Logger.log("Backfilled " + gmailId + ": " + JSON.stringify(result));
        if (!sentSet[gmailId]) {
          sentSet[gmailId] = true;
          sentIds.push(gmailId);
        }
      } catch (err) {
        allSucceeded = false;
        Logger.log("Failed backfill " + gmailId + ": " + err);
      }
    }

    if (allSucceeded) {
      thread.addLabel(label);
    }
  }

  if (sentIds.length > 500) {
    sentIds = sentIds.slice(sentIds.length - 500);
  }
  props.setProperty("SENT_GMAIL_IDS", JSON.stringify(sentIds));
}
