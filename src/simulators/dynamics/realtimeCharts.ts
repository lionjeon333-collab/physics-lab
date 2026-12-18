export class PhaseSpaceHistory {
  readonly capacity: number;
  private q: Float32Array;
  private qDot: Float32Array;
  private twinQ: Float32Array;
  private twinQDot: Float32Array;
  private head = 0;
  private count = 0;
  private hasTwin = false;

  constructor(capacity = 900) {
    this.capacity = capacity;
    this.q = new Float32Array(capacity);
    this.qDot = new Float32Array(capacity);
    this.twinQ = new Float32Array(capacity);
    this.twinQDot = new Float32Array(capacity);
  }

  clear(): void {
    this.head = 0;
    this.count = 0;
    this.hasTwin = false;
  }

  push(q: number, qDot: number, twinQ?: number, twinQDot?: number): void {
    this.q[this.head] = q;
    this.qDot[this.head] = qDot;
    if (twinQ !== undefined && twinQDot !== undefined) {
      this.twinQ[this.head] = twinQ;
      this.twinQDot[this.head] = twinQDot;
      this.hasTwin = true;
    } else {
      this.hasTwin = false;
    }
    this.head = (this.head + 1) % this.capacity;
    if (this.count < this.capacity) this.count++;
  }

  draw(
    ctx: CanvasRenderingContext2D,
    width: number,
    height: number,
    options: {
      xLabel: string;
      yLabel: string;
      isAngleWrapped: boolean;
      minXRange?: number;
      minYRange?: number;
    }
  ): void {
    ctx.clearRect(0, 0, width, height);

    const padL = 44;
    const padR = 14;
    const padT = 14;
    const padB = 26;
    const plotW = width - padL - padR;
    const plotH = height - padT - padB;
    if (plotW <= 10 || plotH <= 10) return;

    // Determine axis bounds
    let xMax = options.isAngleWrapped ? Math.PI : options.minXRange ?? 1.8;
    let yMax = options.minYRange ?? 5.0;

    for (let i = 0; i < this.count; i++) {
      const idx = (this.head - this.count + i + this.capacity) % this.capacity;
      if (!options.isAngleWrapped) {
        const ax = Math.abs(this.q[idx]);
        if (ax > xMax) xMax = ax * 1.12;
      }
      const ay = Math.abs(this.qDot[idx]);
      if (ay > yMax) yMax = ay * 1.12;
      if (this.hasTwin) {
        const tay = Math.abs(this.twinQDot[idx]);
        if (tay > yMax) yMax = tay * 1.12;
      }
    }

    const toPx = (qv: number) => padL + ((qv + xMax) / (2 * xMax)) * plotW;
    const toPy = (qdv: number) => padT + ((yMax - qdv) / (2 * yMax)) * plotH;

    // Plot background & grid
    ctx.fillStyle = '#090f1d';
    ctx.fillRect(padL, padT, plotW, plotH);

    ctx.strokeStyle = 'rgba(51, 65, 85, 0.45)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    for (let k = 0; k <= 4; k++) {
      const gx = padL + (plotW * k) / 4;
      ctx.moveTo(gx, padT);
      ctx.lineTo(gx, padT + plotH);
      const gy = padT + (plotH * k) / 4;
      ctx.moveTo(padL, gy);
      ctx.lineTo(padL + plotW, gy);
    }
    ctx.stroke();

    // Origin crosshairs
    ctx.strokeStyle = 'rgba(148, 163, 184, 0.35)';
    ctx.beginPath();
    ctx.moveTo(padL, padT + plotH * 0.5);
    ctx.lineTo(padL + plotW, padT + plotH * 0.5);
    ctx.moveTo(padL + plotW * 0.5, padT);
    ctx.lineTo(padL + plotW * 0.5, padT + plotH);
    ctx.stroke();

    // Clip curves to plot frame
    ctx.save();
    ctx.beginPath();
    ctx.rect(padL, padT, plotW, plotH);
    ctx.clip();

    const drawSeries = (
      qArr: Float32Array,
      qdArr: Float32Array,
      rgb: string,
      dotColor: string
    ) => {
      if (this.count < 2) return;
      const segments = 6;
      for (let seg = 0; seg < segments; seg++) {
        const start = Math.floor((seg / segments) * (this.count - 1));
        const end = Math.floor(((seg + 1) / segments) * (this.count - 1));
        if (end <= start) continue;
        const alpha = 0.14 + 0.82 * ((seg + 1) / segments);

        ctx.strokeStyle = `rgba(${rgb}, ${alpha.toFixed(2)})`;
        ctx.lineWidth = seg === segments - 1 ? 1.8 : 1.3;
        ctx.beginPath();

        let prevQ = 0;
        for (let i = start; i <= end; i++) {
          const idx = (this.head - this.count + i + this.capacity) % this.capacity;
          const qv = qArr[idx];
          const qdv = qdArr[idx];
          const px = toPx(qv);
          const py = toPy(qdv);
          if (i === start || (options.isAngleWrapped && Math.abs(qv - prevQ) > Math.PI)) {
            ctx.moveTo(px, py);
          } else {
            ctx.lineTo(px, py);
          }
          prevQ = qv;
        }
        ctx.stroke();
      }

      // Highlight latest point
      const lastIdx = (this.head - 1 + this.capacity) % this.capacity;
      ctx.fillStyle = dotColor;
      ctx.beginPath();
      ctx.arc(toPx(qArr[lastIdx]), toPy(qdArr[lastIdx]), 3.5, 0, Math.PI * 2);
      ctx.fill();
    };

    if (this.hasTwin) {
      drawSeries(this.twinQ, this.twinQDot, '244, 63, 94', '#fb7185');
    }
    drawSeries(this.q, this.qDot, '34, 211, 238', '#67e8f9');

    ctx.restore();

    // Frame border
    ctx.strokeStyle = 'rgba(71, 85, 105, 0.7)';
    ctx.lineWidth = 1;
    ctx.strokeRect(padL, padT, plotW, plotH);

    // Axis ticks & labels
    ctx.fillStyle = '#94a3b8';
    ctx.font = '10px ui-monospace, SFMono-Regular, Menlo, monospace';
    ctx.textAlign = 'right';
    ctx.textBaseline = 'middle';
    ctx.fillText(`+${yMax.toFixed(1)}`, padL - 5, padT + 4);
    ctx.fillText('0', padL - 5, padT + plotH * 0.5);
    ctx.fillText(`-${yMax.toFixed(1)}`, padL - 5, padT + plotH - 4);

    ctx.textAlign = 'center';
    ctx.textBaseline = 'top';
    ctx.fillText(
      options.isAngleWrapped ? '-π' : `-${xMax.toFixed(1)}`,
      padL + 6,
      padT + plotH + 5
    );
    ctx.fillText(options.xLabel, padL + plotW * 0.5, padT + plotH + 5);
    ctx.fillText(
      options.isAngleWrapped ? '+π' : `+${xMax.toFixed(1)}`,
      padL + plotW - 6,
      padT + plotH + 5
    );

    // Y-axis unit tag
    ctx.save();
    ctx.fillStyle = '#64748b';
    ctx.textAlign = 'left';
    ctx.textBaseline = 'top';
    ctx.fillText(options.yLabel, padL + 5, padT + 4);
    ctx.restore();
  }
}

export class EnergyHistory {
  readonly capacity: number;
  private t: Float32Array;
  private kinetic: Float32Array;
  private potential: Float32Array;
  private total: Float32Array;
  private head = 0;
  private count = 0;

  constructor(capacity = 500) {
    this.capacity = capacity;
    this.t = new Float32Array(capacity);
    this.kinetic = new Float32Array(capacity);
    this.potential = new Float32Array(capacity);
    this.total = new Float32Array(capacity);
  }

  clear(): void {
    this.head = 0;
    this.count = 0;
  }

  push(t: number, kinetic: number, potential: number, total: number): void {
    this.t[this.head] = t;
    this.kinetic[this.head] = kinetic;
    this.potential[this.head] = potential;
    this.total[this.head] = total;
    this.head = (this.head + 1) % this.capacity;
    if (this.count < this.capacity) this.count++;
  }

  draw(ctx: CanvasRenderingContext2D, width: number, height: number): void {
    ctx.clearRect(0, 0, width, height);

    const padL = 44;
    const padR = 14;
    const padT = 14;
    const padB = 26;
    const plotW = width - padL - padR;
    const plotH = height - padT - padB;
    if (plotW <= 10 || plotH <= 10) return;

    let maxE = 1.0;
    for (let i = 0; i < this.count; i++) {
      const idx = (this.head - this.count + i + this.capacity) % this.capacity;
      if (this.total[idx] > maxE) maxE = this.total[idx];
      if (this.kinetic[idx] > maxE) maxE = this.kinetic[idx];
      if (this.potential[idx] > maxE) maxE = this.potential[idx];
    }
    const yMax = maxE * 1.15;

    const firstIdx = (this.head - this.count + this.capacity) % this.capacity;
    const lastIdx = (this.head - 1 + this.capacity) % this.capacity;
    const tMin = this.count > 0 ? this.t[firstIdx] : 0;
    const tMax = this.count > 1 ? Math.max(this.t[lastIdx], tMin + 1) : tMin + 5;

    const toPx = (tv: number) => padL + ((tv - tMin) / (tMax - tMin)) * plotW;
    const toPy = (ev: number) => padT + (1 - Math.max(0, ev) / yMax) * plotH;

    // Background & grid
    ctx.fillStyle = '#090f1d';
    ctx.fillRect(padL, padT, plotW, plotH);

    ctx.strokeStyle = 'rgba(51, 65, 85, 0.45)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    for (let k = 0; k <= 3; k++) {
      const gy = padT + (plotH * k) / 3;
      ctx.moveTo(padL, gy);
      ctx.lineTo(padL + plotW, gy);
    }
    for (let k = 1; k <= 3; k++) {
      const gx = padL + (plotW * k) / 4;
      ctx.moveTo(gx, padT);
      ctx.lineTo(gx, padT + plotH);
    }
    ctx.stroke();

    ctx.save();
    ctx.beginPath();
    ctx.rect(padL, padT, plotW, plotH);
    ctx.clip();

    const drawLine = (arr: Float32Array, color: string, lineWidth: number) => {
      if (this.count < 2) return;
      ctx.strokeStyle = color;
      ctx.lineWidth = lineWidth;
      ctx.beginPath();
      for (let i = 0; i < this.count; i++) {
        const idx = (this.head - this.count + i + this.capacity) % this.capacity;
        const px = toPx(this.t[idx]);
        const py = toPy(arr[idx]);
        if (i === 0) ctx.moveTo(px, py);
        else ctx.lineTo(px, py);
      }
      ctx.stroke();
    };

    drawLine(this.kinetic, '#22d3ee', 1.5); // T (cyan)
    drawLine(this.potential, '#f59e0b', 1.5); // V (amber)
    drawLine(this.total, '#10b981', 2.1); // E (emerald)

    ctx.restore();

    // Border
    ctx.strokeStyle = 'rgba(71, 85, 105, 0.7)';
    ctx.lineWidth = 1;
    ctx.strokeRect(padL, padT, plotW, plotH);

    // Y ticks
    ctx.fillStyle = '#94a3b8';
    ctx.font = '10px ui-monospace, SFMono-Regular, Menlo, monospace';
    ctx.textAlign = 'right';
    ctx.textBaseline = 'middle';
    ctx.fillText(yMax.toFixed(1), padL - 5, padT + 4);
    ctx.fillText((yMax * 0.5).toFixed(1), padL - 5, padT + plotH * 0.5);
    ctx.fillText('0.0', padL - 5, padT + plotH - 4);

    // X ticks
    ctx.textAlign = 'left';
    ctx.textBaseline = 'top';
    ctx.fillText(`${tMin.toFixed(1)}s`, padL, padT + plotH + 5);
    ctx.textAlign = 'center';
    ctx.fillText('시간 t [s]', padL + plotW * 0.5, padT + plotH + 5);
    ctx.textAlign = 'right';
    ctx.fillText(`${tMax.toFixed(1)}s`, padL + plotW, padT + plotH + 5);

    // Unit tag
    ctx.fillStyle = '#64748b';
    ctx.textAlign = 'left';
    ctx.textBaseline = 'top';
    ctx.fillText('E [J]', padL + 5, padT + 4);
  }
}
