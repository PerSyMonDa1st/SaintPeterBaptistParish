CREATE SCHEMA IF NOT EXISTS office_mirror;

CREATE TABLE IF NOT EXISTS office_mirror._mirror_meta (
  id INT PRIMARY KEY DEFAULT 1,
  last_synced_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  source_host TEXT,
  row_counts JSONB NOT NULL DEFAULT '{}'::jsonb
);

-- Excludes legacy admin.password column so MD5 hashes never leave the office PC.
CREATE TABLE IF NOT EXISTS office_mirror.admin (
  id INT PRIMARY KEY,
  parcode TEXT,
  username TEXT,
  fullname TEXT,
  position TEXT,
  approved SMALLINT
);

CREATE TABLE IF NOT EXISTS office_mirror.tblparishsettings (
  id INT PRIMARY KEY,
  parcode TEXT,
  parname TEXT,
  paradd TEXT,
  arstart INT,
  cvstart INT,
  genfund NUMERIC(14, 2),
  confund NUMERIC(14, 2),
  pp TEXT,
  vic1 TEXT,
  vic2 TEXT,
  vic3 TEXT
);

CREATE TABLE IF NOT EXISTS office_mirror.tblcode (
  id INT PRIMARY KEY,
  category TEXT,
  chrono INT,
  code TEXT,
  codename TEXT
);

CREATE TABLE IF NOT EXISTS office_mirror.tblcodeitems (
  id INT PRIMARY KEY,
  category TEXT,
  codeid TEXT,
  subcode INT,
  codeitemname TEXT,
  descriptions TEXT
);

CREATE TABLE IF NOT EXISTS office_mirror.tblsched (
  id INT PRIMARY KEY,
  parcode TEXT,
  item TEXT,
  value TEXT
);

CREATE TABLE IF NOT EXISTS office_mirror.tblbackup (
  id INT PRIMARY KEY,
  date TIMESTAMP
);

CREATE TABLE IF NOT EXISTS office_mirror.usedreceipt (
  id INT PRIMARY KEY,
  parcode TEXT,
  userid INT,
  date TEXT,
  receipt INT,
  donor TEXT,
  print SMALLINT
);

CREATE TABLE IF NOT EXISTS office_mirror.tblincome (
  id INT PRIMARY KEY,
  usedreceiptid INT,
  code TEXT,
  codeitemnameid INT,
  transacseq INT,
  particulars TEXT,
  amount NUMERIC(14, 2)
);

CREATE TABLE IF NOT EXISTS office_mirror.tbltime (
  id INT PRIMARY KEY,
  tblincomeid INT,
  date TEXT,
  time TEXT
);

CREATE TABLE IF NOT EXISTS office_mirror.usedvoucher (
  id INT PRIMARY KEY,
  date TEXT,
  parcode TEXT,
  userid INT,
  voucher INT,
  payee TEXT,
  approved TEXT,
  print SMALLINT
);

CREATE TABLE IF NOT EXISTS office_mirror.tbldisburse (
  id INT PRIMARY KEY,
  usedvoucherid INT,
  transacseq INT,
  code TEXT,
  codeitemnameid INT,
  particulars TEXT,
  amount NUMERIC(14, 2)
);

CREATE TABLE IF NOT EXISTS office_mirror.tblcuria (
  id INT PRIMARY KEY,
  parcode TEXT,
  date TEXT,
  category TEXT,
  details TEXT,
  amount NUMERIC(14, 2)
);

CREATE TABLE IF NOT EXISTS office_mirror.tbltrialbalance (
  id INT PRIMARY KEY,
  parcode TEXT,
  monyear TEXT,
  begingenfund NUMERIC(14, 2),
  beginconsfund NUMERIC(14, 2)
);

CREATE TABLE IF NOT EXISTS office_mirror.tblbonorum (
  id INT PRIMARY KEY,
  tbldisburseid INT,
  location TEXT,
  quantity INT,
  description TEXT,
  donation TEXT,
  remarks TEXT
);

CREATE TABLE IF NOT EXISTS office_mirror.baptism (
  id INT PRIMARY KEY,
  parishname TEXT,
  parishadd TEXT,
  fullname TEXT,
  father TEXT,
  mother TEXT,
  bornin TEXT,
  birthdate TEXT,
  bapdate TEXT,
  sponsor_1 TEXT,
  sponsor_2 TEXT,
  minister TEXT,
  reg_no INT,
  reg_page INT,
  reg_line INT,
  remarks TEXT
);

CREATE TABLE IF NOT EXISTS office_mirror.confirmation (
  id INT PRIMARY KEY,
  parishname TEXT,
  parishadd TEXT,
  confirmdate TEXT,
  fullname TEXT,
  father TEXT,
  mother TEXT,
  sponsor_1 TEXT,
  sponsor_2 TEXT,
  minister TEXT,
  reg_no INT,
  reg_page INT,
  reg_line INT,
  remarks TEXT
);

CREATE TABLE IF NOT EXISTS office_mirror.marriage (
  id INT PRIMARY KEY,
  parishname TEXT,
  parishadd TEXT,
  marriagedate TEXT,
  groom TEXT,
  groomage INT,
  groomfather TEXT,
  groommother TEXT,
  bride TEXT,
  brideage INT,
  bridefather TEXT,
  bridemother TEXT,
  sponsor_1 TEXT,
  sponsor_2 TEXT,
  minister TEXT,
  reg_no INT,
  reg_page INT,
  reg_line INT,
  remarks TEXT
);

CREATE TABLE IF NOT EXISTS office_mirror.death (
  id INT PRIMARY KEY,
  parishname TEXT,
  parishadd TEXT,
  fullname TEXT,
  residence TEXT,
  status TEXT,
  age INT,
  father TEXT,
  mother TEXT,
  marriedto TEXT,
  deathdate TEXT,
  burialdate TEXT,
  cemetery TEXT,
  cause TEXT,
  sacrament TEXT,
  reg_no INT,
  reg_page INT,
  remarks TEXT
);

CREATE TABLE IF NOT EXISTS office_mirror.cemetery (
  id INT PRIMARY KEY,
  cemetery TEXT
);

CREATE TABLE IF NOT EXISTS office_mirror.laybrgy (
  id INT PRIMARY KEY,
  namebrgy TEXT
);

CREATE TABLE IF NOT EXISTS office_mirror.laybrgyzone (
  id INT PRIMARY KEY,
  laybrgyid INT,
  zonename TEXT
);

CREATE TABLE IF NOT EXISTS office_mirror.laybrgyhh (
  id INT PRIMARY KEY,
  laybrgyid INT,
  layzoneid INT,
  hhno INT
);

CREATE INDEX IF NOT EXISTS idx_om_usedreceipt_par_date ON office_mirror.usedreceipt (parcode, date);
CREATE INDEX IF NOT EXISTS idx_om_tblincome_receipt ON office_mirror.tblincome (usedreceiptid);
CREATE INDEX IF NOT EXISTS idx_om_tbltime_income ON office_mirror.tbltime (tblincomeid);
CREATE INDEX IF NOT EXISTS idx_om_usedvoucher_par_date ON office_mirror.usedvoucher (parcode, date);
CREATE INDEX IF NOT EXISTS idx_om_tbldisburse_voucher ON office_mirror.tbldisburse (usedvoucherid);
CREATE INDEX IF NOT EXISTS idx_om_tblbonorum_disburse ON office_mirror.tblbonorum (tbldisburseid);
CREATE INDEX IF NOT EXISTS idx_om_tblcuria_par_date ON office_mirror.tblcuria (parcode, date);
CREATE INDEX IF NOT EXISTS idx_om_tbltrialbalance_par_my ON office_mirror.tbltrialbalance (parcode, monyear);
