import { NextRequest, NextResponse } from "next/server";

// Mock file upload - in production would upload to S3, GCS, etc.
export async function POST(req: NextRequest) {
  try {
    const formData = await req.formData();
    const file = formData.get("file") as File | null;
    const folder = (formData.get("folder") as string) || "general";

    if (!file) {
      return NextResponse.json(
        { error: "NO_FILE", message: "فایلی ارسال نشده است" },
        { status: 400 }
      );
    }

    if (file.size > 10 * 1024 * 1024) {
      return NextResponse.json(
        { error: "FILE_TOO_LARGE", message: "حجم فایل بیش از ۱۰ مگابایت است" },
        { status: 400 }
      );
    }

    // Mock URL - in production this would be a real CDN URL
    const fileName = `${folder}/${Date.now()}_${file.name}`;
    const url = `/mock-uploads/${fileName}`;

    return NextResponse.json({
      success: true,
      message: "فایل با موفقیت بارگذاری شد",
      data: {
        url,
        fileName,
        fileSize: file.size,
        mimeType: file.type,
      },
    });
  } catch {
    return NextResponse.json(
      { error: "UPLOAD_ERROR", message: "خطا در بارگذاری فایل" },
      { status: 500 }
    );
  }
}
