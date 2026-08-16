export async function sendOTP(mobile: string, code: string): Promise<boolean> {
  try {
    const apiKey = process.env.SMS_IR_API_KEY;
    const templateId = process.env.SMS_IR_TEMPLATE_ID;

    if (!apiKey || !templateId) {
      console.error('SMS.ir API Key or Template ID is missing.');
      return false;
    }

    const response = await fetch('https://api.sms.ir/v1/send/verify', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'X-API-KEY': apiKey,
      },
      body: JSON.stringify({
        mobile: mobile,
        templateId: Number(templateId),
        parameters: [
          {
            name: 'OTP',
            value: code,
          },
        ],
      }),
    });

    const data = await response.json();
    return data.status === 1;
  } catch (error) {
    console.error('Error sending SMS via sms.ir:', error);
    return false;
  }
}