import { NextResponse } from "next/server";
import { apiError } from "@/lib/api";
import { requireUser } from "@/lib/auth/session";
import { getAuthorizedFileDownload } from "@/features/resumes/service";
import { sanitizeDownloadName } from "@/features/resumes/validation";

export async function GET(
  _request: Request,
  context: { params: Promise<{ fileId: string }> },
) {
  try {
    const user = await requireUser();
    const { fileId } = await context.params;
    const file = await getAuthorizedFileDownload(fileId, user);
    const safeName = sanitizeDownloadName(file.originalName, file.ext);
    const asciiName = safeName.replace(/[^\x20-\x7e]/g, "_");

    return new NextResponse(new Uint8Array(file.buffer), {
      status: 200,
      headers: {
        "Content-Type": file.mimeType,
        "Content-Disposition": `attachment; filename="${asciiName}"; filename*=UTF-8''${encodeURIComponent(safeName)}`,
        "Content-Length": String(file.buffer.byteLength),
        "X-Content-Type-Options": "nosniff",
        "Cache-Control": "private, no-store",
      },
    });
  } catch (error) {
    return apiError(error);
  }
}
