"use client";

import React, { useCallback, useState } from 'react';
import { Upload, Image as ImageIcon, X, Loader2 } from 'lucide-react';
import { cn } from '@/lib/utils';
import { Button } from '@/components/ui/button';

interface ImageUploaderProps {
  onUpload: (file: File) => void;
  isProcessing: boolean;
}

const ImageUploader = ({ onUpload, isProcessing }: ImageUploaderProps) => {
  const [dragActive, setDragActive] = useState(false);
  const [preview, setPreview] = useState<string | null>(null);

  const handleDrag = useCallback((e: React.DragEvent) => {
    e.preventDefault();
    e.stopPropagation();
    if (e.type === "dragenter" || e.type === "dragover") {
      setDragActive(true);
    } else if (e.type === "dragleave") {
      setDragActive(false);
    }
  }, []);

  const handleDrop = useCallback((e: React.DragEvent) => {
    e.preventDefault();
    e.stopPropagation();
    setDragActive(false);
    
    if (e.dataTransfer.files && e.dataTransfer.files[0]) {
      const file = e.dataTransfer.files[0];
      if (file.type.startsWith('image/')) {
        setPreview(URL.createObjectURL(file));
        onUpload(file);
      }
    }
  }, [onUpload]);

  const handleChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    e.preventDefault();
    if (e.target.files && e.target.files[0]) {
      const file = e.target.files[0];
      setPreview(URL.createObjectURL(file));
      onUpload(file);
    }
  };

  const clearPreview = () => {
    setPreview(null);
  };

  return (
    <div className="w-full max-w-2xl mx-auto">
      {!preview ? (
        <div
          onDragEnter={handleDrag}
          onDragLeave={handleDrag}
          onDragOver={handleDrag}
          onDrop={handleDrop}
          className={cn(
            "relative border-2 border-dashed rounded-2xl p-12 transition-all duration-300 flex flex-col items-center justify-center gap-4 cursor-pointer",
            dragActive ? "border-primary bg-primary/5 scale-[1.02]" : "border-muted-foreground/20 hover:border-primary/50 hover:bg-muted/50"
          )}
        >
          <input
            type="file"
            className="absolute inset-0 w-full h-full opacity-0 cursor-pointer"
            onChange={handleChange}
            accept="image/*"
            disabled={isProcessing}
          />
          <div className="p-4 rounded-full bg-primary/10 text-primary">
            <Upload size={32} />
          </div>
          <div className="text-center">
            <p className="text-lg font-semibold">Click or drag image to upload</p>
            <p className="text-sm text-muted-foreground">Supports JPG, PNG, WEBP</p>
          </div>
        </div>
      ) : (
        <div className="relative rounded-2xl overflow-hidden border bg-card shadow-lg group">
          <img src={preview} alt="Preview" className="w-full h-auto max-h-[400px] object-contain bg-black/5" />
          
          {isProcessing ? (
            <div className="absolute inset-0 bg-background/60 backdrop-blur-sm flex flex-col items-center justify-center gap-4">
              <Loader2 className="w-10 h-10 text-primary animate-spin" />
              <p className="font-medium text-lg animate-pulse">Analyzing products...</p>
            </div>
          ) : (
            <button
              onClick={clearPreview}
              className="absolute top-4 right-4 p-2 bg-background/80 hover:bg-destructive hover:text-white rounded-full shadow-md transition-colors"
            >
              <X size={20} />
            </button>
          )}
        </div>
      )}
    </div>
  );
};

export default ImageUploader;