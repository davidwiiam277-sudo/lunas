
import "server-only";

import {
  DeleteObjectCommand,
  GetObjectCommand,
  PutObjectCommand,
  S3Client,
} from "@aws-sdk/client-s3";

let r2Client: S3Client | null = null;

function getR2Config() {
  const accountId = process.env.CLOUDFLARE_R2_ACCOUNT_ID;
  const accessKeyId = process.env.CLOUDFLARE_R2_ACCESS_KEY_ID;
  const secretAccessKey =
    process.env.CLOUDFLARE_R2_SECRET_ACCESS_KEY;
  const bucketName = process.env.CLOUDFLARE_R2_BUCKET_NAME;

  if (
    !accountId ||
    !accessKeyId ||
    !secretAccessKey ||
    !bucketName
  ) {
    throw new Error(
      "Cloudflare R2 environment variables are missing."
    );
  }

  return {
    endpoint: `https://${accountId}.r2.cloudflarestorage.com`,
    accessKeyId,
    secretAccessKey,
    bucketName,
  };
}

function getR2Client(): S3Client {
  if (r2Client) return r2Client;

  const config = getR2Config();

  r2Client = new S3Client({
    region: "auto",
    endpoint: config.endpoint,
    credentials: {
      accessKeyId: config.accessKeyId,
      secretAccessKey: config.secretAccessKey,
    },
  });

  return r2Client;
}

export async function uploadPaymentProof(input: {
  storagePath: string;
  file: Uint8Array;
  mimeType: string;
}) {
  const config = getR2Config();

  await getR2Client().send(
    new PutObjectCommand({
      Bucket: config.bucketName,
      Key: input.storagePath,
      Body: input.file,
      ContentType: input.mimeType,
      ContentLength: input.file.byteLength,
    })
  );
}

export async function deletePaymentProof(
  storagePath: string
) {
  const config = getR2Config();

  await getR2Client().send(
    new DeleteObjectCommand({
      Bucket: config.bucketName,
      Key: storagePath,
    })
  );
}

export async function downloadPaymentProof(
  storagePath: string
): Promise<Uint8Array> {
  const config = getR2Config();

  const result = await getR2Client().send(
    new GetObjectCommand({
      Bucket: config.bucketName,
      Key: storagePath,
    })
  );

  if (!result.Body) {
    throw new Error("Payment proof file was not found in R2.");
  }

  return new Uint8Array(
    await result.Body.transformToByteArray()
  );
}
