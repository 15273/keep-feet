import {
  S3Client,
  PutObjectCommand,
  GetObjectCommand,
  CreateBucketCommand,
  HeadBucketCommand,
  DeleteObjectCommand,
} from "@aws-sdk/client-s3";
import { getSignedUrl } from "@aws-sdk/s3-request-presigner";
import { env } from "../config.js";

export const s3 = new S3Client({
  region: env.s3.region,
  endpoint: env.s3.endpoint,
  forcePathStyle: env.s3.forcePathStyle,
  credentials: {
    accessKeyId: env.s3.accessKey,
    secretAccessKey: env.s3.secretKey,
  },
});

async function ensureBucket(bucket: string) {
  try {
    await s3.send(new HeadBucketCommand({ Bucket: bucket }));
  } catch {
    try {
      await s3.send(new CreateBucketCommand({ Bucket: bucket }));
    } catch {
      /* race / already exists */
    }
  }
}

export async function ensureBuckets() {
  await ensureBucket(env.s3.bucketMedia);
  await ensureBucket(env.s3.bucketPrivate);
}

export async function putPrivateObject(key: string, body: Buffer, contentType: string) {
  await s3.send(
    new PutObjectCommand({
      Bucket: env.s3.bucketPrivate,
      Key: key,
      Body: body,
      ContentType: contentType,
    }),
  );
  return key;
}

export async function putPublicObject(key: string, body: Buffer, contentType: string) {
  await s3.send(
    new PutObjectCommand({
      Bucket: env.s3.bucketMedia,
      Key: key,
      Body: body,
      ContentType: contentType,
    }),
  );
  return key;
}

export function publicObjectUrl(key: string) {
  const base = env.s3.publicEndpoint.replace(/\/$/, "");
  if (env.s3.forcePathStyle) {
    return `${base}/${env.s3.bucketMedia}/${key}`;
  }
  return `${base}/${key}`;
}

export async function getPublicObjectBuffer(key: string): Promise<Buffer> {
  const out = await s3.send(
    new GetObjectCommand({ Bucket: env.s3.bucketMedia, Key: key }),
  );
  const bytes = await out.Body?.transformToByteArray();
  if (!bytes) throw new Error("empty object");
  return Buffer.from(bytes);
}

export async function getPrivateObjectBuffer(key: string): Promise<Buffer> {
  const out = await s3.send(
    new GetObjectCommand({ Bucket: env.s3.bucketPrivate, Key: key }),
  );
  const bytes = await out.Body?.transformToByteArray();
  if (!bytes) throw new Error("empty object");
  return Buffer.from(bytes);
}

export async function signedPrivateGetUrl(key: string) {
  return getSignedUrl(
    s3,
    new GetObjectCommand({ Bucket: env.s3.bucketPrivate, Key: key }),
    { expiresIn: env.s3.signedUrlTtl },
  );
}

export async function deletePrivateObject(key: string) {
  try {
    await s3.send(new DeleteObjectCommand({ Bucket: env.s3.bucketPrivate, Key: key }));
  } catch {
    /* best-effort */
  }
}
