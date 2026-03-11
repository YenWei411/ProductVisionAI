"use client";

import React, { useState, useEffect } from 'react';
import ImageUploader from '@/components/ImageUploader';
import ProductResults, { ProductData } from '@/components/ProductResults';
import { motion, AnimatePresence } from 'framer-motion';
import { Progress } from "@/components/ui/progress";
import { 
  resizeImage, 
  detectProducts, 
  getProductDetails, 
  DetectionResult 
} from '@/lib/vision-service';
import { showError } from '@/utils/toast';

const Index = () => {
  const [isProcessing, setIsProcessing] = useState(false);
  const [status, setStatus] = useState<string>("");
  const [progress, setProgress] = useState(0);
  const [results, setResults] = useState<{
    originalImage: string;
    detections: DetectionResult[];
    products: ProductData[];
  } | null>(null);

  // Cycle through random messages during processing
  useEffect(() => {
    let interval: NodeJS.Timeout;
    if (isProcessing) {
      const messages = [
        "Detecting shelf layout...",
        "Identifying product categories...",
        "Extracting product names...",
        "Counting individual units...",
        "Analyzing price tags...",
        "Checking for promotions...",
        "Determining product facing...",
        "Finalizing inventory report..."
      ];
      let index = 0;
      interval = setInterval(() => {
        setStatus(messages[index % messages.length]);
        setProgress((prev) => Math.min(prev + (100 - prev) * 0.1, 95));
        index++;
      }, 2000);
    } else {
      setProgress(0);
    }
    return () => clearInterval(interval);
  }, [isProcessing]);

  const handleUpload = async (file: File) => {
    if (!import.meta.env.VITE_ALIBABA_API_KEY) {
      showError("API Key missing. Please add VITE_ALIBABA_API_KEY to your environment.");
      return;
    }

    setIsProcessing(true);
    setResults(null);
    setProgress(5);
    
    try {
      setStatus("Optimizing image...");
      // Resize image to prevent payload errors while maintaining detail
      const base64 = await resizeImage(file, 1600);
      const imageUrl = URL.createObjectURL(file);

      setStatus("Detecting products...");
      const detections = await detectProducts(base64);
      
      if (detections.length === 0) {
        showError("No products detected in the image.");
        setIsProcessing(false);
        return;
      }

      setStatus("Analyzing details...");
      const details = await getProductDetails(base64, detections);

      setStatus("Counting inventory...");
      
      // 1. Map Phase 1 detections to Phase 2 details
      const detailMap: Record<string, any> = {};
      details.forEach(d => {
        const key = (d.original_label || "").trim();
        if (key) {
          detailMap[key] = d;
        }
      });

      // 2. Extract prices from Phase 1 tags
      const priceFromTag: Record<string, string> = {};
      detections.forEach(det => {
        if (det.type === 'price_tag') {
          const prod = det.associated_product?.trim();
          const price = det.associated_price?.trim();
          if (prod && price && price.startsWith('RM')) {
            if (!priceFromTag[prod]) {
              priceFromTag[prod] = price;
            }
          }
        }
      });

      // 3. Consolidate products by Brand + Name to prevent duplicate rows
      const consolidated: Record<string, ProductData> = {};
      
      const productDetections = detections.filter(d => d.type !== 'price_tag');
      
      productDetections.forEach(det => {
        const rawLabel = det.label.trim();
        // Skip unknown items
        if (rawLabel.toLowerCase() === 'unknown') return;

        const detail = detailMap[rawLabel];
        
        // If detail extraction still says unknown, skip it
        const brand = detail?.brand || "Unknown";
        if (brand.toLowerCase() === 'unknown') return;

        const name = detail?.product_name || rawLabel;
        const key = `${brand}-${name}`.toLowerCase();

        if (consolidated[key]) {
          consolidated[key].quantity += 1;
        } else {
          // Price priority: 1. from price tag detection 2. from phase 2 3. N/A
          let price = priceFromTag[rawLabel];
          if (!price && detail) {
            price = detail.price;
          }
          if (!price || price === "-") {
            price = "-";
          }

          consolidated[key] = {
            id: key,
            brand: brand,
            name: name,
            quantity: 1,
            price: price,
            promotion: detail?.promotion || "None",
            facing: detail?.facing_angle || "front_facing"
          };
        }
      });

      const finalProducts = Object.values(consolidated).sort((a, b) => a.brand.localeCompare(b.brand));

      setProgress(100);
      setTimeout(() => {
        setResults({
          originalImage: imageUrl,
          detections: detections,
          products: finalProducts
        });
        setIsProcessing(false);
      }, 500);
    } catch (error) {
      console.error(error);
      showError("An error occurred during analysis.");
      setIsProcessing(false);
    }
  };

  return (
    <div className="min-h-screen bg-[radial-gradient(ellipse_at_top,_var(--tw-gradient-stops))] from-primary/5 via-background to-background pb-20">
      <div className="container mx-auto px-4 pt-12">
        <header className="text-center mb-12">
          <motion.h1 
            initial={{ opacity: 0, y: -10 }}
            animate={{ opacity: 1, y: 0 }}
            className="text-5xl md:text-6xl font-black tracking-tight mb-4 bg-clip-text text-transparent bg-gradient-to-b from-foreground to-foreground/70"
          >
            Product Vision AI
          </motion.h1>
          
          <motion.div 
            initial={{ opacity: 0, y: -10 }}
            animate={{ opacity: 1, y: 0 }}
            className="max-w-2xl mx-auto space-y-4"
          >
            <p className="text-xl text-muted-foreground">
              Our AI automatically detects products, counts inventory, and provides detailed insights on pricing and promotions.
            </p>
            
            <AnimatePresence mode="wait">
              {isProcessing ? (
                <motion.div 
                  initial={{ opacity: 0, scale: 0.95 }}
                  animate={{ opacity: 1, scale: 1 }}
                  exit={{ opacity: 0, scale: 0.95 }}
                  className="space-y-3 pt-4"
                >
                  <div className="flex justify-between text-sm font-medium text-primary">
                    <span>{status}</span>
                    <span>{Math.round(progress)}%</span>
                  </div>
                  <Progress value={progress} className="h-2 w-full" />
                </motion.div>
              ) : !results && (
                <motion.p 
                  initial={{ opacity: 0 }}
                  animate={{ opacity: 1 }}
                  className="text-sm text-primary/60 font-medium uppercase tracking-wider"
                >
                  DETECT • COUNT • TELLS
                </motion.p>
              )}
            </AnimatePresence>
          </motion.div>
        </header>

        <main className="max-w-6xl mx-auto">
          <div className="mb-8">
            <ImageUploader onUpload={handleUpload} isProcessing={isProcessing} />
          </div>

          <AnimatePresence mode="wait">
            {results && (
              <ProductResults 
                originalImage={results.originalImage} 
                detections={results.detections}
                products={results.products} 
              />
            )}
          </AnimatePresence>
        </main>
      </div>
    </div>
  );
};

export default Index;