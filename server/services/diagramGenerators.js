/**
 * diagramGenerators.js
 * Generates raw SVG strings for specific diagram subtypes based on provided data,
 * and converts them to crisp PNGs using sharp.
 */
const sharp = require('sharp');

async function generateProcessFlowSVG(data) {
    if (!data || !data.nodes || !Array.isArray(data.nodes) || data.nodes.length === 0) {
        return null;
    }
    const nodes = data.nodes;
    const boxW = 160;
    const boxH = 60;
    const padding = 20;
    const arrowW = 40;
    const marginX = 20;
    const marginY = 20;

    // Determine grid (max 5 items per row to prevent crowding)
    const maxPerRow = 5;
    const rows = Math.ceil(nodes.length / maxPerRow);
    
    // Calculate total SVG dimensions
    const svgW = Math.min(nodes.length, maxPerRow) * (boxW + arrowW) - arrowW + (marginX * 2);
    const svgH = rows * boxH + (rows - 1) * padding + (marginY * 2);

    let svgStr = `<svg xmlns="http://www.w3.org/2000/svg" width="100%" height="100%" viewBox="0 0 ${svgW} ${svgH}" font-family="Arial, sans-serif">`;
    
    // Arrow definition
    svgStr += `
      <defs>
        <marker id="arrowhead" markerWidth="10" markerHeight="7" refX="9" refY="3.5" orient="auto">
          <polygon points="0 0, 10 3.5, 0 7" fill="#666666" />
        </marker>
      </defs>`;

    for (let i = 0; i < nodes.length; i++) {
        const row = Math.floor(i / maxPerRow);
        const col = i % maxPerRow;
        
        const x = marginX + col * (boxW + arrowW);
        const y = marginY + row * (boxH + padding);

        // Draw Box
        svgStr += `<rect x="${x}" y="${y}" width="${boxW}" height="${boxH}" rx="8" ry="8" fill="#F0F4F8" stroke="#0070C0" stroke-width="2" />`;
        
        // Draw Text (split into lines roughly if too long, or just simple truncation for now, we'll use a basic centered text)
        const text = nodes[i].length > 25 ? nodes[i].substring(0, 22) + '...' : nodes[i];
        svgStr += `<text x="${x + boxW/2}" y="${y + boxH/2 + 5}" font-size="14" fill="#333333" text-anchor="middle" font-weight="bold">${text}</text>`;

        // Draw Arrow to next box (if not last in row and not last overall)
        if (col < maxPerRow - 1 && i < nodes.length - 1) {
            const arrowStartX = x + boxW;
            const arrowStartY = y + boxH / 2;
            const arrowEndX = arrowStartX + arrowW;
            svgStr += `<line x1="${arrowStartX}" y1="${arrowStartY}" x2="${arrowEndX - 4}" y2="${arrowStartY}" stroke="#666666" stroke-width="3" marker-end="url(#arrowhead)" />`;
        }
    }

    svgStr += `</svg>`;
    
    // Convert to crisp PNG
    const pngBuffer = await sharp(Buffer.from(svgStr)).png().toBuffer();
    return `data:image/png;base64,${pngBuffer.toString('base64')}`;
}

async function generateTimelineSVG(data) {
    if (!data || !data.nodes || !Array.isArray(data.nodes) || data.nodes.length === 0) {
        return null;
    }
    const nodes = data.nodes;
    const numNodes = nodes.length;
    
    const svgW = 1000;
    const svgH = 300;
    const startX = 50;
    const endX = svgW - 50;
    const lineY = 150;
    const interval = (endX - startX) / (numNodes > 1 ? numNodes - 1 : 1);

    let svgStr = `<svg xmlns="http://www.w3.org/2000/svg" width="100%" height="100%" viewBox="0 0 ${svgW} ${svgH}" font-family="Arial, sans-serif">`;
    
    // Main timeline horizontal line
    svgStr += `<line x1="${startX}" y1="${lineY}" x2="${endX}" y2="${lineY}" stroke="#CCCCCC" stroke-width="6" stroke-linecap="round" />`;

    for (let i = 0; i < nodes.length; i++) {
        const x = startX + (i * interval);
        // Draw Node point
        svgStr += `<circle cx="${x}" cy="${lineY}" r="12" fill="#0070C0" stroke="#FFFFFF" stroke-width="3" />`;
        
        // Alternate text position above and below
        const isAbove = i % 2 === 0;
        const textY = isAbove ? lineY - 30 : lineY + 45;
        const text = nodes[i].length > 40 ? nodes[i].substring(0, 37) + '...' : nodes[i];
        
        svgStr += `<text x="${x}" y="${textY}" font-size="16" fill="#333333" text-anchor="middle" font-weight="bold">${text}</text>`;
    }

    svgStr += `</svg>`;
    const pngBuffer = await sharp(Buffer.from(svgStr)).png().toBuffer();
    return `data:image/png;base64,${pngBuffer.toString('base64')}`;
}

async function generateQuadrantSVG(data) {
    if (!data || !data.items || !Array.isArray(data.items)) {
        return null;
    }
    const svgW = 800;
    const svgH = 600;
    const margin = 60;
    const plotW = svgW - margin * 2;
    const plotH = svgH - margin * 2;
    const midX = margin + plotW / 2;
    const midY = margin + plotH / 2;

    let svgStr = `<svg xmlns="http://www.w3.org/2000/svg" width="100%" height="100%" viewBox="0 0 ${svgW} ${svgH}" font-family="Arial, sans-serif">`;

    // Background Quadrants
    svgStr += `<rect x="${margin}" y="${margin}" width="${plotW/2}" height="${plotH/2}" fill="#FDF5E6" />`; // Top-left
    svgStr += `<rect x="${midX}" y="${margin}" width="${plotW/2}" height="${plotH/2}" fill="#E6F4EA" />`; // Top-right
    svgStr += `<rect x="${margin}" y="${midY}" width="${plotW/2}" height="${plotH/2}" fill="#FCE8E6" />`; // Bottom-left
    svgStr += `<rect x="${midX}" y="${midY}" width="${plotW/2}" height="${plotH/2}" fill="#F0F4F8" />`; // Bottom-right

    // Axes
    svgStr += `<line x1="${margin}" y1="${midY}" x2="${svgW - margin}" y2="${midY}" stroke="#666666" stroke-width="3" />`; // X-axis
    svgStr += `<line x1="${midX}" y1="${margin}" x2="${midX}" y2="${svgH - margin}" stroke="#666666" stroke-width="3" />`; // Y-axis

    // Labels
    const xLabel = data.x_label || "X-Axis";
    const yLabel = data.y_label || "Y-Axis";
    svgStr += `<text x="${midX}" y="${svgH - 20}" font-size="18" fill="#333333" text-anchor="middle" font-weight="bold">${xLabel}</text>`;
    svgStr += `<text x="20" y="${midY}" font-size="18" fill="#333333" text-anchor="middle" font-weight="bold" transform="rotate(-90 20 ${midY})">${yLabel}</text>`;

    // Data Points
    data.items.forEach(item => {
        // x and y should be 0.0 to 1.0
        const itemX = margin + ((item.x || 0.5) * plotW);
        // y is usually bottom-up, so invert for SVG
        const itemY = svgH - margin - ((item.y || 0.5) * plotH);
        
        svgStr += `<circle cx="${itemX}" cy="${itemY}" r="8" fill="#0070C0" stroke="#FFFFFF" stroke-width="2" />`;
        svgStr += `<text x="${itemX}" y="${itemY - 15}" font-size="14" fill="#222222" text-anchor="middle" font-weight="bold">${item.label || ''}</text>`;
    });

    svgStr += `</svg>`;
    const pngBuffer = await sharp(Buffer.from(svgStr)).png().toBuffer();
    return `data:image/png;base64,${pngBuffer.toString('base64')}`;
}

const generateDiagramSVG = async (subtype, data) => {
    switch(subtype) {
        case 'process_flow': return generateProcessFlowSVG(data);
        case 'timeline': return generateTimelineSVG(data);
        case 'quadrant': return generateQuadrantSVG(data);
        default: return null;
    }
};

module.exports = generateDiagramSVG;
