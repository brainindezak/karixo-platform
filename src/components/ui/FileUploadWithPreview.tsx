"use client";

import { useState, useRef, useCallback } from "react";
import { Upload, X, Image as ImageIcon, File as FileIcon, AlertCircle } from "lucide-react";
import { Button } from "./Button";

interface UploadedFile {
  id: string;
  file: File;
  preview?: string;
}

interface FileUploadWithPreviewProps {
  label?: string;
  accept?: string;
  maxSizeMB?: number;
  maxFiles?: number;
  onChange?: (files: File[]) => void;
  value?: File[];
  hint?: string;
  error?: string;
}

export function FileUploadWithPreview({
  label,
  accept = "image/*,.pdf",
  maxSizeMB = 5,
  maxFiles = 5,
  onChange,
  value = [],
  hint,
  error,
}: FileUploadWithPreviewProps) {
  const [files, setFiles] = useState<UploadedFile[]>([]);
  const inputRef = useRef<HTMLInputElement>(null);

  const handleFiles = useCallback(
    (fileList: FileList) => {
      const newFiles: UploadedFile[] = [];
      for (const file of Array.from(fileList).slice(0, maxFiles - files.length)) {
        if (file.size > maxSizeMB * 1024 * 1024) {
          continue;
        }
        const preview = file.type.startsWith("image/") ? URL.createObjectURL(file) : undefined;
        newFiles.push({ id: `tmp_${Date.now()}_${file.name}`, file, preview });
      }
      const updated = [...files, ...newFiles];
      setFiles(updated);
      onChange?.(updated.map((f) => f.file));
    },
    [files.length, maxFiles, maxSizeMB, onChange]
  );

  const removeFile = (id: string) => {
    const updated = files.filter((f) => f.id !== id);
    setFiles(updated);
    onChange?.(updated.map((f) => f.file));
    // Revoke preview URLs
    files.forEach((f) => f.preview && URL.revokeObjectURL(f.preview));
  };

  const handleDrop = useCallback(
    (e: React.DragEvent) => {
      e.preventDefault();
      if (e.dataTransfer.files.length) {
        handleFiles(e.dataTransfer.files);
      }
    },
    [handleFiles]
  );

  const handlePaste = useCallback(
    (e: React.ClipboardEvent) => {
      if (e.clipboardData.files.length) {
        handleFiles(e.clipboardData.files);
      }
    },
    [handleFiles]
  );

  return (
    <div className="w-full">
      {label && <label className="block text-sm font-medium text-[#a1a1aa] mb-1.5">{label}</label>}

      <div
        onClick={() => inputRef.current?.click()}
        onDrop={handleDrop}
        onDragOver={(e) => e.preventDefault()}
        onPaste={handlePaste}
        className={`border-2 border-dashed rounded-2xl p-6 text-center cursor-pointer transition-all ${
          error ? "border-[#ef4444] bg-[#ef4444]/5" : "border-[#27272a] hover:border-[#3f3f46] bg-[#09090b]"
        }`}
      >
        <input
          ref={inputRef}
          type="file"
          accept={accept}
          multiple
          onChange={(e) => e.target.files && handleFiles(e.target.files)}
          className="hidden"
        />
        <Upload size={28} className="mx-auto text-[#71717a] mb-2" />
        <p className="text-sm font-medium">فایل را اینجا رها کنید یا کلیک کنید</p>
        <p className="text-xs text-[#71717a] mt-1">
          حداکثر {maxSizeMB} مگابایت • حداکثر {maxFiles} فایل
          {hint && ` • ${hint}`}
        </p>
      </div>

      {error && <p className="mt-2 text-xs text-[#ef4444]">{error}</p>}

      {files.length > 0 && (
        <div className="mt-3 space-y-2">
          {files.map((f) => {
            const isImage = f.file.type.startsWith("image/");
            return (
              <div key={f.id} className="flex items-center gap-2 bg-[#18181b] border border-[#27272a] rounded-xl p-3">
                <div className="w-12 h-12 rounded-lg bg-[#09090b] flex items-center justify-center shrink-0 overflow-hidden">
                  {isImage && f.preview ? (
                    <img src={f.preview} alt={f.file.name} className="w-full h-full object-cover" />
                  ) : (
                    <FileIcon size={20} className="text-[#71717a]" />
                  )}
                </div>
                <div className="flex-1 min-w-0">
                  <div className="text-xs font-medium truncate">{f.file.name}</div>
                  <div className="text-[10px] text-[#71717a]">
                    {(f.file.size / 1024).toFixed(1)} کیلوبایت
                  </div>
                </div>
                <button
                  onClick={(e) => {
                    e.stopPropagation();
                    removeFile(f.id);
                  }}
                  className="p-1 rounded-lg hover:bg-[#27272a] text-[#71717a] hover:text-[#ef4444] transition-colors shrink-0"
                  aria-label="حذف"
                >
                  <X size={14} />
                </button>
              </div>
            );
          })}
        </div>
      )}

      {files.length === maxFiles && (
        <p className="text-xs text-[#f59e0b] mt-2">حداکثر تعداد فایل‌ها انتخاب شد</p>
      )}
    </div>
  );
}
