import QRCodeLib from 'qrcode';
import * as Print from 'expo-print';
import type { Asset } from '@/types/database';

// Printing for QR labels. Same label layout and CSS as the PWA's print windows in
// AssetMasterList.jsx, but rendered through the phone's print dialog (expo-print).
// QR images are inline SVG strings, so no canvas or network access is needed.

const escapeHtml = (s: string) =>
  s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

const qrSvg = (value: string) => QRCodeLib.toString(value, { type: 'svg', margin: 1, color: { dark: '#000000', light: '#ffffff' } });

export async function printSingleLabel(asset: Asset, locationPath: string, schoolName: string) {
  if (!asset.qr_code_id) return;
  const svg = await qrSvg(asset.qr_code_id);
  const html = `<!DOCTYPE html><html><head><meta name="viewport" content="width=device-width, initial-scale=1" />
  <style>
    * { margin: 0; padding: 0; box-sizing: border-box; }
    body { font-family: Arial, sans-serif; display: flex; justify-content: center; align-items: flex-start; padding-top: 2cm; background: white; }
    .label { width: 6cm; border: 1px solid #ccc; border-radius: 8px; padding: 12px; text-align: center; }
    .app-name { font-size: 8px; color: #0d9488; font-weight: bold; letter-spacing: 1px; margin-bottom: 8px; }
    .qr-img { width: 180px; height: 180px; margin: 0 auto 8px; }
    .qr-img svg { width: 100%; height: 100%; }
    .qr-id { font-family: monospace; font-size: 13px; font-weight: bold; color: #000; margin-bottom: 3px; }
    .reg-no { font-size: 8px; color: #666; margin-bottom: 6px; word-break: break-all; }
    .asset-name { font-size: 10px; font-weight: bold; color: #111; margin-bottom: 2px; }
    .label-location, .label-school { font-size: 8px; color: #888; margin-bottom: 2px; }
  </style></head><body>
  <div class="label">
    <div class="app-name">ARUS-SAMS</div>
    <div class="qr-img">${svg}</div>
    <div class="qr-id">${escapeHtml(asset.qr_code_id)}</div>
    <div class="reg-no">${escapeHtml(asset.registration_no || 'No Registration No.')}</div>
    <div class="asset-name">${escapeHtml(asset.asset_name)}</div>
    <div class="label-location">${escapeHtml(locationPath)}</div>
    <div class="label-school">${escapeHtml(schoolName)}</div>
  </div></body></html>`;
  await Print.printAsync({ html });
}

export async function printAllLabels(assets: Asset[], schoolName: string) {
  const printable = assets.filter((a) => a.qr_code_id);
  if (!printable.length) throw new Error('No assets with QR codes found.');
  const labels = await Promise.all(
    printable.map(async (a) => {
      const svg = await qrSvg(a.qr_code_id!);
      return `<div class="label">
        <div class="app-name">ARUS-SAMS</div>
        <div class="qr-img">${svg}</div>
        <div class="qr-id">${escapeHtml(a.qr_code_id!)}</div>
        <div class="reg-no">${escapeHtml(a.registration_no || '')}</div>
        <div class="asset-name">${escapeHtml(a.asset_name)}</div>
        <div class="school">${escapeHtml(schoolName)}</div>
      </div>`;
    }),
  );
  const html = `<!DOCTYPE html><html><head><style>
    * { margin: 0; padding: 0; box-sizing: border-box; }
    body { font-family: Arial, sans-serif; background: white; padding: 10mm; }
    .grid { display: grid; grid-template-columns: repeat(3, 1fr); gap: 5mm; }
    .label { border: 1px dashed #ccc; border-radius: 4px; padding: 6px; text-align: center; page-break-inside: avoid; }
    .app-name { font-size: 7px; color: #0d9488; font-weight: bold; margin-bottom: 4px; letter-spacing: 1px; }
    .qr-img { width: 100px; height: 100px; margin: 0 auto 4px; }
    .qr-img svg { width: 100%; height: 100%; }
    .qr-id { font-family: monospace; font-size: 9px; font-weight: bold; margin-bottom: 2px; }
    .reg-no { font-size: 6px; color: #666; margin-bottom: 3px; word-break: break-all; }
    .asset-name { font-size: 8px; font-weight: bold; margin-bottom: 1px; }
    .school { font-size: 6px; color: #888; }
  </style></head><body><div class="grid">${labels.join('')}</div></body></html>`;
  await Print.printAsync({ html });
}
