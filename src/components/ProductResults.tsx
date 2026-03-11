"use client";

import React, { useEffect, useRef } from 'react';
import { 
  Table, 
  TableBody, 
  TableCell, 
  TableHead, 
  TableHeader, 
  TableRow 
} from "@/components/ui/table";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { motion } from "framer-motion";
import { DetectionResult } from '@/lib/vision-service';
import { Package } from 'lucide-react';

export interface ProductData {
  id: string;
  brand: string;
  name: string;
  quantity: number;
  price: string;
  promotion: string;
  facing: string;
}

interface ProductResultsProps {
  originalImage: string;
  detections: DetectionResult[];
  products: ProductData[];
}

const ProductResults = ({ originalImage, detections, products }: ProductResultsProps) => {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const totalUnits = products.reduce((sum, p) => sum + p.quantity, 0);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;

    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const img = new Image();
    img.src = originalImage;
    img.onload = () => {
      canvas.width = img.width;
      canvas.height = img.height;
      ctx.drawImage(img, 0, 0);

      const colorPalette = [
        '#ef4444', '#22c55e', '#3b82f6', '#eab308', '#a855f7', 
        '#ec4899', '#f97316', '#06b6d4', '#8b5cf6', '#10b981',
      ];

      // Filter out unknown detections for drawing
      const visibleDetections = detections.filter(d => d.label.toLowerCase() !== 'unknown');
      const uniqueLabels = Array.from(new Set(visibleDetections.map(d => d.label)));
      
      const labelColorMap: Record<string, string> = {};
      uniqueLabels.forEach((label, index) => {
        labelColorMap[label] = colorPalette[index % colorPalette.length];
      });

      visibleDetections.forEach((det) => {
        const [x1, y1, x2, y2] = det.bbox_2d;
        const color = labelColorMap[det.label];

        const absX1 = (x1 / 1000) * canvas.width;
        const absY1 = (y1 / 1000) * canvas.height;
        const absX2 = (x2 / 1000) * canvas.width;
        const absY2 = (y2 / 1000) * canvas.height;

        ctx.strokeStyle = color;
        ctx.lineWidth = Math.max(3, canvas.width / 300);
        ctx.lineJoin = 'round';
        ctx.strokeRect(absX1, absY1, absX2 - absX1, absY2 - absY1);

        ctx.fillStyle = color;
        const fontSize = Math.max(14, canvas.width / 50);
        ctx.font = `bold ${fontSize}px sans-serif`;
        const textMetrics = ctx.measureText(det.label);
        const padding = 8;
        
        const labelY = absY1 > fontSize + padding ? absY1 - padding : absY1 + fontSize + padding;
        
        ctx.fillRect(absX1, labelY - fontSize, textMetrics.width + (padding * 2), fontSize + 4);
        ctx.fillStyle = 'white';
        ctx.fillText(det.label, absX1 + padding, labelY - 4);
      });
    };
  }, [originalImage, detections]);

  const formatPromotion = (promo: string) => {
    if (!promo) return null;
    const lower = promo.toLowerCase().trim();
    if (lower === 'none' || lower === 'n/a' || lower === '') return null;
    return promo.replace(/^promotion:\s*/i, '').trim();
  };

  return (
    <div className="grid grid-cols-1 lg:grid-cols-2 gap-8 mt-12">
      <motion.div
        initial={{ opacity: 0, x: -20 }}
        animate={{ opacity: 1, x: 0 }}
        transition={{ duration: 0.5 }}
      >
        <Card className="overflow-hidden border-none shadow-xl bg-card/50 backdrop-blur-sm">
          <CardHeader className="pb-2">
            <CardTitle className="text-xl font-bold">Annotated Detection</CardTitle>
          </CardHeader>
          <CardContent className="p-4">
            <div className="relative w-full overflow-hidden rounded-lg border bg-black/5 shadow-inner">
              <canvas ref={canvasRef} className="w-full h-auto block" />
            </div>
          </CardContent>
        </Card>
      </motion.div>

      <motion.div
        initial={{ opacity: 0, x: 20 }}
        animate={{ opacity: 1, x: 0 }}
        transition={{ duration: 0.5, delay: 0.2 }}
      >
        <Card className="border-none shadow-xl bg-card/50 backdrop-blur-sm h-full">
          <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-4">
            <CardTitle className="text-xl font-bold">Product Inventory</CardTitle>
            <div className="flex items-center gap-2 bg-primary/10 text-primary px-3 py-1 rounded-full">
              <Package size={16} />
              <span className="text-sm font-bold">{totalUnits} Total Units</span>
            </div>
          </CardHeader>
          <CardContent>
            <div className="rounded-md border overflow-hidden">
              <Table>
                <TableHeader className="bg-muted/50">
                  <TableRow>
                    <TableHead className="font-bold">Brand</TableHead>
                    <TableHead className="font-bold">Product Name</TableHead>
                    <TableHead className="text-center font-bold">Qty</TableHead>
                    <TableHead className="font-bold">Price</TableHead>
                    <TableHead className="font-bold">Promo</TableHead>
                    <TableHead className="font-bold">Facing</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {products.map((product) => {
                    const cleanedPromo = formatPromotion(product.promotion);
                    return (
                      <TableRow key={product.id} className="hover:bg-primary/5 transition-colors">
                        <TableCell className="font-bold text-primary/80">{product.brand}</TableCell>
                        <TableCell className="font-medium">{product.name}</TableCell>
                        <TableCell className="text-center">
                          <Badge variant="secondary" className="rounded-full px-3">
                            {product.quantity}
                          </Badge>
                        </TableCell>
                        <TableCell className="font-semibold text-primary">{product.price}</TableCell>
                        <TableCell className="text-sm">
                          {cleanedPromo ? (
                            <Badge className="bg-emerald-500 hover:bg-emerald-600">{cleanedPromo}</Badge>
                          ) : (
                            <span className="text-muted-foreground">None</span>
                          )}
                        </TableCell>
                        <TableCell>
                          <Badge variant="outline" className="capitalize">
                            {product.facing.replace('_', ' ')}
                          </Badge>
                        </TableCell>
                      </TableRow>
                    );
                  })}
                </TableBody>
              </Table>
            </div>
          </CardContent>
        </Card>
      </motion.div>
    </div>
  );
};

export default ProductResults;