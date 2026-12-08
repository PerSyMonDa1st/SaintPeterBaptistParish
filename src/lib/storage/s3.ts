import {
  CreateBucketCommand,
  DeleteObjectCommand,
  GetObjectCommand,
  HeadBucketCommand,
  HeadObjectCommand,
  PutObjectCommand,
  S3Client,
} from "@aws-sdk/client-s3";
import { getSignedUrl } from "@aws-sdk/s3-request-presigner";
import { getEnv, type AppEnv } from "@/lib/env";

let cachedS3: S3Client | null = null;
let bucketEnsured = false;

export function shouldAutoCreateBucket(env: AppEnv): boolean {
  if (env.S3_AUTO_CREATE_BUCKET !== undefined) {
    return env.S3_AUTO_CREATE_BUCKET;
  }
  if (env.AWS_ENDPOINT_URL_S3) {
    return false;
  }
  return env.NODE_ENV !== "production" || env.NODE_ORIGIN === "local";
}

export function getS3Client(): S3Client {
  if (!cachedS3) {
    const env = getEnv();
    cachedS3 = new S3Client({
      endpoint: env.S3_ENDPOINT,
      region: env.S3_REGION,
      forcePathStyle: env.S3_FORCE_PATH_STYLE,
      credentials: {
        accessKeyId: env.S3_ACCESS_KEY,
        secretAccessKey: env.S3_SECRET_KEY,
      },
    });
  }
  return cachedS3;
}

export async function ensureBucketExists(): Promise<void> {
  if (bucketEnsured) return;
  const env = getEnv();
  if (!shouldAutoCreateBucket(env)) {
    bucketEnsured = true;
    return;
  }
  const s3 = getS3Client();
  const bucket = env.S3_BUCKET;
  try {
    await s3.send(new HeadBucketCommand({ Bucket: bucket }));
  } catch {
    await s3.send(new CreateBucketCommand({ Bucket: bucket }));
  }
  bucketEnsured = true;
}

export async function putObjectBytes(
  key: string,
  body: Buffer,
  contentType = "application/octet-stream"
): Promise<void> {
  await ensureBucketExists();
  await getS3Client().send(
    new PutObjectCommand({
      Bucket: getEnv().S3_BUCKET,
      Key: key,
      Body: body,
      ContentType: contentType,
    })
  );
}

export async function getObjectBytes(key: string): Promise<Buffer> {
  const res = await getS3Client().send(
    new GetObjectCommand({
      Bucket: getEnv().S3_BUCKET,
      Key: key,
    })
  );
  if (!res.Body) throw new Error(`Missing object body for key ${key}`);
  const bytes = await res.Body.transformToByteArray();
  return Buffer.from(bytes);
}

export async function deleteObjectBytes(key: string): Promise<void> {
  await getS3Client().send(
    new DeleteObjectCommand({
      Bucket: getEnv().S3_BUCKET,
      Key: key,
    })
  );
}

export async function headObjectExists(key: string): Promise<boolean> {
  try {
    await getS3Client().send(new HeadObjectCommand({ Bucket: getEnv().S3_BUCKET, Key: key }));
    return true;
  } catch {
    return false;
  }
}

export async function createPresignedBlobUrl(
  key: string,
  direction: "UPLOAD" | "DOWNLOAD",
  expiresInSeconds = 300
): Promise<string> {
  await ensureBucketExists();
  const bucket = getEnv().S3_BUCKET;
  const command =
    direction === "UPLOAD"
      ? new PutObjectCommand({ Bucket: bucket, Key: key })
      : new GetObjectCommand({ Bucket: bucket, Key: key });
  return getSignedUrl(getS3Client(), command, { expiresIn: expiresInSeconds });
}
