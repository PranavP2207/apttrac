import { NextResponse } from "next/server";
import { apiError } from "@/lib/api";
import { assertRole } from "@/lib/auth/permissions";
import { AccessError, requireUser } from "@/lib/auth/session";
import { env } from "@/lib/env";
import { DomainError } from "@/lib/errors";
import { uploadResume } from "@/features/resumes/service";
import { MAX_RESUME_BYTES } from "@/features/resumes/validation";

const MAX_MULTIPART_BYTES = MAX_RESUME_BYTES + 1024 * 1024;

export async function POST(request: Request) {
  try {
    const user = await requireUser();
    assertRole(user, ["ADMIN", "RECRUITER"]);
    if (request.headers.get("origin") !== new URL(env.NEXTAUTH_URL).origin) {
      throw new AccessError(403, "Open this action in AptTraC and try again.");
    }
    const contentType = request.headers.get("content-type") ?? "";
    if (!contentType.toLowerCase().includes("multipart/form-data")) {
      throw new DomainError(400, "Upload a resume using multipart form data.");
    }
    const contentLength = Number(request.headers.get("content-length") || 0);
    if (contentLength > MAX_MULTIPART_BYTES) {
      throw new DomainError(400, "Resume files must be 5 MB or smaller.");
    }

    const formData = await request.formData();
    const fileEntry = formData.get("file");
    const candidateId = formData.get("candidateId");
    const applicationId = formData.get("applicationId");

    if (!(fileEntry instanceof File)) {
      throw new DomainError(400, "Select a PDF or DOCX file to upload.");
    }
    if (typeof candidateId !== "string" || !candidateId.trim()) {
      throw new DomainError(400, "Select a candidate for this resume.");
    }

    const arrayBuffer = await fileEntry.arrayBuffer();
    const result = await uploadResume(
      {
        fileName: fileEntry.name,
        buffer: Buffer.from(arrayBuffer),
        candidateId: candidateId.trim(),
        applicationId:
          typeof applicationId === "string" && applicationId.trim()
            ? applicationId.trim()
            : undefined,
      },
      user,
    );

    return NextResponse.json(result, { status: 201 });
  } catch (error) {
    return apiError(error);
  }
}
