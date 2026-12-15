import QRCode from 'qrcode';
import { useMemo } from 'react';

interface QrCodeMatrixProps {
  value: string;
  size?: number;
  className?: string;
}

export function QrCodeMatrix({ value, size = 220, className = '' }: QrCodeMatrixProps) {
  const matrix = useMemo(() => {
    const qr = QRCode.create(value, { errorCorrectionLevel: 'M' });
    const count = qr.modules.size;
    const cells: Array<{ x: number; y: number }> = [];
    for (let row = 0; row < count; row += 1) {
      for (let col = 0; col < count; col += 1) {
        if (qr.modules.get(row, col)) {
          cells.push({ x: col, y: row });
        }
      }
    }
    return { count, cells };
  }, [value]);

  const margin = 3;
  const viewBoxSize = matrix.count + margin * 2;

  return (
    <svg
      width={size}
      height={size}
      viewBox={`0 0 ${viewBoxSize} ${viewBoxSize}`}
      role="img"
      aria-label="Player payment QR code"
      shapeRendering="crispEdges"
      className={`block bg-white ${className}`}
    >
      <rect width={viewBoxSize} height={viewBoxSize} fill="#FFFFFF" />
      <g fill="#0F172A">
        {matrix.cells.map((cell) => (
          <rect
            key={`${cell.x}-${cell.y}`}
            x={cell.x + margin}
            y={cell.y + margin}
            width={1}
            height={1}
          />
        ))}
      </g>
    </svg>
  );
}
