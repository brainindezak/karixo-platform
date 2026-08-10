import Link from "next/link";
import { Button } from "@/components/ui/Button";

export default function NotFound() {
  return (
    <div className="min-h-screen bg-bg flex items-center justify-center p-4">
      <div className="text-center max-w-md">
        <div className="text-9xl font-black text-accent/20 mb-4">۴۰۴</div>
        <h1 className="text-2xl font-bold mb-3">صفحه یافت نشد</h1>
        <p className="text-text-secondary mb-8 leading-relaxed">
          صفحه‌ای که به دنبال آن هستید وجود ندارد یا حذف شده است.
          می‌توانید به صفحه اصلی بازگردید.
        </p>
        <div className="flex gap-3 justify-center">
          <Link href="/">
            <Button size="lg">بازگشت به خانه</Button>
          </Link>
          <Link href="/services">
            <Button variant="outline" size="lg">مشاهده خدمات</Button>
          </Link>
        </div>
      </div>
    </div>
  );
}
