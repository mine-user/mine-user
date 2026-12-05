import 'server-only';

import { createHmac, timingSafeEqual } from 'node:crypto';

import { getMobileCloudEnv, type MobileCloudEnv } from '@/config/env';

const API_BASE = 'https://miniapp.yun.139.com/richlifeApp/devapp';
const AUDIO_SUFFIXES = new Set([
  'aac',
  'aiff',
  'ape',
  'flac',
  'm4a',
  'mp3',
  'ogg',
  'opus',
  'wav',
  'wma',
]);
const MAX_RESPONSE_BYTES = 2 * 1024 * 1024;
const REQUEST_TIMEOUT_MS = 15_000;

export class MobileCloudError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'MobileCloudError';
  }
}

export interface MobileCloudTrack {
  title: string;
  artist: string;
  src: string;
  contentId: string;
}

export function getMobileCloudConfiguration(): MobileCloudEnv | null {
  return getMobileCloudEnv();
}

function escapeXml(value: string): string {
  return value
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&apos;');
}

function decodeXml(value: string): string {
  return value
    .replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, '$1')
    .replace(/&(#x[\da-f]+|#\d+|amp|lt|gt|quot|apos);/gi, (entity, name: string) => {
      const normalized = name.toLowerCase();
      if (normalized === 'amp') return '&';
      if (normalized === 'lt') return '<';
      if (normalized === 'gt') return '>';
      if (normalized === 'quot') return '"';
      if (normalized === 'apos') return "'";
      const codePoint = normalized.startsWith('#x')
        ? Number.parseInt(normalized.slice(2), 16)
        : Number.parseInt(normalized.slice(1), 10);
      return Number.isInteger(codePoint) && codePoint >= 0 && codePoint <= 0x10ffff
        ? String.fromCodePoint(codePoint)
        : entity;
    });
}

function extractTag(source: string, name: string): string | undefined {
  const content = extractTagContent(source, name);
  return content === undefined ? undefined : decodeXml(content.replace(/<[^>]*>/g, '').trim());
}

function extractTagContent(source: string, name: string): string | undefined {
  const expression = new RegExp(`<${name}(?:\\s[^>]*)?>([\\s\\S]*?)<\\/${name}\\s*>`, 'i');
  return expression.exec(source)?.[1];
}

function extractTagBlocks(source: string, name: string): string[] {
  const expression = new RegExp(`<${name}(?:\\s[^>]*)?>([\\s\\S]*?)<\\/${name}\\s*>`, 'gi');
  return [...source.matchAll(expression)].map((match) => match[1]);
}

function assertSuccessfulXml(xml: string): void {
  if (xml.length > MAX_RESPONSE_BYTES || /<!DOCTYPE|<!ENTITY/i.test(xml)) {
    throw new MobileCloudError('移动云盘返回了无效响应');
  }

  const resultCode = /<result\b[^>]*\bresultCode\s*=\s*["']?([^"'\s>]+)/i.exec(xml)?.[1];
  if (resultCode !== '0') {
    throw new MobileCloudError('移动云盘 API 请求失败');
  }
}

async function postXml(
  config: MobileCloudEnv,
  endpoint: string,
  body: string,
): Promise<string> {
  let response: Response;
  try {
    response = await fetch(`${API_BASE}/${endpoint}`, {
      method: 'POST',
      headers: {
        Accept: 'application/xml, text/xml',
        'Content-Type': 'text/xml; charset=UTF-8',
        appid: config.appId,
        secretkey: config.secretKey,
        accesstoken: config.accessToken,
        deviceid: config.deviceId,
        channelid: config.channelId,
      },
      body,
      cache: 'no-store',
      signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
    });
  } catch {
    throw new MobileCloudError('无法连接移动云盘服务');
  }

  const contentLength = Number(response.headers.get('content-length'));
  if (Number.isFinite(contentLength) && contentLength > MAX_RESPONSE_BYTES) {
    throw new MobileCloudError('移动云盘响应过大');
  }
  if (!response.ok) {
    throw new MobileCloudError('移动云盘服务暂时不可用');
  }

  const xml = await response.text();
  if (new TextEncoder().encode(xml).byteLength > MAX_RESPONSE_BYTES) {
    throw new MobileCloudError('移动云盘响应过大');
  }
  assertSuccessfulXml(xml);
  return xml;
}

export async function listMobileCloudMusic(config: MobileCloudEnv): Promise<MobileCloudTrack[]> {
  const xml = await postXml(
    config,
    'getdisk',
    [
      '<getDisk>',
      `<catalogID>${escapeXml(config.musicCatalogId)}</catalogID>`,
      '<entryShareCatalogID></entryShareCatalogID>',
      '<filterType>2</filterType>',
      '<catalogType>-1</catalogType>',
      '<contentType>2</contentType>',
      '<contentSortType>1</contentSortType>',
      '<sortDirection>0</sortDirection>',
      '<startNumber>-1</startNumber>',
      '</getDisk>',
    ].join(''),
  );

  const contentList = extractTagContent(xml, 'contentList');
  if (contentList === undefined) {
    throw new MobileCloudError('移动云盘未返回音乐文件列表');
  }

  return extractTagBlocks(contentList, 'contentInfo')
    .map((content): MobileCloudTrack | undefined => {
      const contentId = extractTag(content, 'contentID')?.trim();
      const title = extractTag(content, 'contentName')?.trim();
      const suffix = (extractTag(content, 'contentSuffix') ?? title?.split('.').pop() ?? '')
        .replace(/^\./, '')
        .toLowerCase();
      if (
        !contentId ||
        !title ||
        !/^[A-Za-z0-9_-]{1,64}$/.test(contentId) ||
        !AUDIO_SUFFIXES.has(suffix)
      ) {
        return undefined;
      }

      const signature = signContentId(config.secretKey, config.musicCatalogId, contentId);
      const query = new URLSearchParams({ contentId, signature });
      return {
        title,
        artist: '移动云盘',
        contentId,
        src: `/api/music/cloud-drive/play?${query.toString()}`,
      };
    })
    .filter((track): track is MobileCloudTrack => track !== undefined);
}

export async function getMobileCloudDownloadUrl(
  config: MobileCloudEnv,
  contentId: string,
): Promise<string> {
  const xml = await postXml(
    config,
    'downloadRequest',
    [
      '<downloadRequest>',
      `<contentID>${escapeXml(contentId)}</contentID>`,
      '<entryShareCatalogID></entryShareCatalogID>',
      '</downloadRequest>',
    ].join(''),
  );
  const downloadUrl = extractTag(xml, 'String');
  if (!downloadUrl) {
    throw new MobileCloudError('移动云盘未返回下载地址');
  }

  let parsedUrl: URL;
  try {
    parsedUrl = new URL(downloadUrl);
  } catch {
    throw new MobileCloudError('移动云盘返回了无效下载地址');
  }
  if (parsedUrl.protocol !== 'https:' || parsedUrl.username || parsedUrl.password) {
    throw new MobileCloudError('移动云盘返回了不安全的下载地址');
  }
  return parsedUrl.toString();
}

function signContentId(secretKey: string, catalogId: string, contentId: string): string {
  return createHmac('sha256', secretKey)
    .update(`${catalogId}:${contentId}`)
    .digest('base64url');
}

export function isValidMobileCloudSignature(
  secretKey: string,
  catalogId: string,
  contentId: string,
  signature: string,
): boolean {
  if (!/^[A-Za-z0-9_-]{1,64}$/.test(contentId) || !/^[A-Za-z0-9_-]{43}$/.test(signature)) {
    return false;
  }

  const expected = Buffer.from(signContentId(secretKey, catalogId, contentId));
  const received = Buffer.from(signature);
  return expected.length === received.length && timingSafeEqual(expected, received);
}
