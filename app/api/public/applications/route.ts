import { NextResponse } from "next/server";
import { apiError } from "@/lib/api";
import { env } from "@/lib/env";
import { DomainError } from "@/lib/errors";
import { MAX_RESUME_BYTES } from "@/features/resumes/validation";
import {
  consumePublicApplicationRateLimit,
  getClientIp,
} from "@/features/careers/rate-limit";
import {
  submitPublicApplication,
  type PublicApplicationResumeInput,
} from "@/features/careers/service";

const MAX_MULTIPART_BYTES = MAX_RESUME_BYTES + 1024 * 1024;

function readStringField(formData: FormData, key: string): string {
  const value = formData.get(key);
  return typeof value === "string" ? value : "";
}

export async function POST(request: Request) {
  try {
    const origin = request.headers.get("origin");
    if (origin && origin !== new URL(env.NEXTAUTH_URL).origin) {
      return NextResponse.json(
        { error: "Open this application form in AptTraC and try again." },
        { status: 403 },
      );
    }

    const rateLimit = consumePublicApplicationRateLimit(getClientIp(request));
    if (!rateLimit.allowed) {
      return NextResponse.json(
        {
          error:
            "Too many applications submitted. Please wait a few minutes and try again.",
        },
        {
          status: 429,
          headers: { "Retry-After": String(rateLimit.retryAfterSeconds) },
        },
      );
    }

    const contentType = request.headers.get("content-type") ?? "";
    if (!contentType.toLowerCase().includes("multipart/form-data")) {
      throw new DomainError(
        400,
        "Submit this application using multipart form data.",
      );
    }

    const contentLength = Number(request.headers.get("content-length") || 0);
    if (contentLength > MAX_MULTIPART_BYTES) {
      throw new DomainError(400, "Resume files must be 5 MB or smaller.");
    }

    let formData: FormData;
    try {
      formData = await request.formData();
    } catch {
      throw new DomainError(400, "Could not read the submitted form data.");
    }

    let resume: PublicApplicationResumeInput | null = null;
    const resumeEntry = formData.get("resume");
    if (
      resumeEntry instanceof File &&
      (resumeEntry.size > 0 || resumeEntry.name !== "")
    ) {
      const arrayBuffer = await resumeEntry.arrayBuffer();
      resume = {
        fileName: resumeEntry.name,
        buffer: Buffer.from(arrayBuffer),
      };
    }

    const result = await submitPublicApplication(
      {
        jobSlug: readStringField(formData, "jobSlug"),
        name: readStringField(formData, "name"),
        email: readStringField(formData, "email"),
        phone: readStringField(formData, "phone"),
        linkedinUrl: readStringField(formData, "linkedinUrl"),
        coverLetter: readStringField(formData, "coverLetter"),
      },
      resume,
    );

    return NextResponse.json(result, {
      status: 201,
      headers: { "Cache-Control": "no-store" },
    });
  } catch (error) {
    return apiError(error);
  }
}
