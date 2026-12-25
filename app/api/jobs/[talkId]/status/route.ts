import { NextResponse } from "next/server";
import { GetObjectCommand, S3ServiceException } from "@aws-sdk/client-s3";
import { bucket, s3Client } from "@/lib/jobs-server";
import { TALK_ID } from "@/lib/manifest";
import { publicStatus } from "@/lib/job-status";

export const dynamic = "force-dynamic";

type Props = { params: Promise<{ talkId: string }> };

const NO_STORE = { "Cache-Control": "no-store" };

// GET /api/jobs/<talkId>/status  (sin clave: el talkId lleva un sufijo aleatorio)
// Lee talks/<talkId>.status.json (contrato 3). Si todavía no existe, la charla está "En cola" (QUEUED).
export async function GET(_req: Request, { params }: Props) {
  const { talkId } = await params;
  if (!TALK_ID.test(talkId)) return NextResponse.json({ error: "identificador inválido" }, { status: 400 });
  const Bucket = bucket();
  if (!Bucket) return NextResponse.json({ talkId, status: "UNAVAILABLE", error: "sin bucket configurado" }, { status: 503, headers: NO_STORE });

  try {
    const obj = await s3Client().send(new GetObjectCommand({ Bucket, Key: `talks/${talkId}.status.json` }));
    const raw = JSON.parse((await obj.Body?.transformToString()) ?? "{}");
    return NextResponse.json(publicStatus(talkId, raw), { headers: NO_STORE });
  } catch (e) {
    const code = e instanceof S3ServiceException ? e.$metadata.httpStatusCode : undefined;
    // 403 también: sin s3:ListBucket, S3 responde 403 en vez de 404 a una clave que no existe.
    if (code === 404 || code === 403) return NextResponse.json({ talkId, status: "QUEUED" }, { headers: NO_STORE });
    if (e instanceof SyntaxError) return NextResponse.json({ talkId, status: "UNKNOWN", error: "estado ilegible" }, { headers: NO_STORE });
    throw e;
  }
}
