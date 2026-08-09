"use client";

import { useState, useRef } from "react";
import { Upload, File as FileIcon, X, Image as ImageIcon } from "lucide-react";

interface FileUploaderProps {
  label?: string;
  accept?: string;
  maxSizeMB?: number;
  multiple?: boolean;
  onUpload: (files: File[]) => void;
  hint?: string;
}

export function FileUploader({
  label,
  accept = "image/*,.pdf",
  maxSizeMB = 5,
  multiple = false,
  onUpload,
  hint,
}: FileUploaderProps) {
  const [dragging, setDragging] = useState(false);
  const [files, setFiles] = useState<File[]>([]);
  const [error, setError] = useState<string>("");
  const inputRef = useRef<HTMLInputElement>(null);

  const handleFiles = (fileList: FileList | null) => {
    if (!fileList) return;
    const arr = Array.from(fileList);
    const maxBytes = maxSizeMB * 1024 * 1024;
    const invalid = arr.find((f) => f.size > maxBytes);
    if (invalid) {
      setError(`فایل "${invalid.name}" بزرگتر از ${maxSizeMB} مگابایت است`);
      return;
    }
    setError("");
    setFiles(multiple ? [...files, ...arr] : arr);
    onUpload(multiple ? [...files, ...arr] : arr);
  };

  const remove = (i: number) => {
    const newFiles = files.filter((_, idx) => idx !== i);
    setFiles(newFiles);
    onUpload(newFiles);
  };

  return (
    <div className="w-full">
      {label && <label className="block text-sm font-medium text-[#a1a1aa] mb-1.5">{label}</label>}

      <div
        onDragOver={(e) => { e.preventDefault(); setDragging(true); }}
        onDragLeave={() => setDragging(false)}
        onDrop={(e) => {
          e.preventDefault();
          setDragging(false);
          handleFiles(e.dataTransfer.files);
        }}
        onClick={() => inputRef.current?.click()}
        className={`border-2 border-dashed rounded-2xl p-6 text-center cursor-pointer transition-all ${
          dragging ? "border-[#3b82f6] bg-[#3b82f6]/5" : "border-[#27272a] hover:border-[#3f3f46] bg-[#09090b]"
        }`}
      >
        <input
          ref={inputRef}
          type="file"
          accept={accept}
          multiple={multiple}
          onChange={(e) => handleFiles(e.target.files)}
          className="hidden"
        />
        <Upload size={28} className="mx-auto text-[#71717a] mb-2" />
        <p className="text-sm font-medium">فایل را اینجا رها کنید یا کلیک کنید</p>
        <p className="text-xs text-[#71717a] mt-1">
          حداکثر {maxSizeMB.toLocaleString("fa-IR")} مگابایت
          {hint && ` • ${hint}`}
        </p>
      </div>

      {error && <p className="mt-2 text-xs text-[#ef4444]">{error}</p>}

      {files.length > 0 && (
        <div className="mt-3 space-y-2">
          {files.map((file, i) => (
            <div key={i} className="flex items-center gap-2 bg-[#18181b] border border-[#27272a] rounded-xl p-3">
              <div className="w-8 h-8 rounded-lg bg-[#3b82f6]/10 flex items-center justify-center text-[#3b82f6]">
                {file.type.startsWith("image/") ? <ImageIcon size={16} /> : <FileIcon size={16} />}
              </div>
              <div className="flex-1 min-w-0">
                <div className="text-xs font-medium truncate">{file.name}</div>
                <div className="text-[10px] text-[#71717a]">
                  {(file.size / 1024).toFixed(1)} کیلوبایت
                </div>
              </div>
              <button
                onClick={(e) => { e.stopPropagation(); remove(i); }}
                className="p-1 rounded-lg hover:bg-[#27272a] text-[#71717a] hover:text-[#ef4444] transition-colors"
              >
                <X size={14} />
              </button>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
