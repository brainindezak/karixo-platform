import { NextResponse } from 'next/server';
import { sendOTP } from '@/sms';

export async function POST(request: Request) {
  try {
    const body = await request.json();
    const { mobile } = body;

    if (!mobile) {
      return NextResponse.json(
        { success: false, message: 'شماره موبایل الزامی است.' },
        { status: 400 }
      );
    }

    // تولید کد ۶ رقمی تصادفی
    const code = Math.floor(100000 + Math.random() * 900000).toString();

    // ارسال پیامک واقعی از طریق sms.ir
    const isSent = await sendOTP(mobile, code);

    if (!isSent) {
      return NextResponse.json(
        { success: false, message: 'خطا در ارسال پیامک با sms.ir' },
        { status: 500 }
      );
    }

    return NextResponse.json({
      success: true,
      message: 'کد تأیید با موفقیت ارسال شد.',
      code: code,
    });
  } catch (error) {
    console.error('OTP Route Error:', error);
    return NextResponse.json(
      { success: false, message: 'خطای سرور' },
      { status: 500 }
    );
  }
}