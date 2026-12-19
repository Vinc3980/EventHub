import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  CHAT_ATTACHMENT_LIMITS,
  ChatAttachmentError,
  DANGEROUS_EXTENSIONS,
  attachmentTypeLabel,
  classifyChatAttachment,
  documentPreviewKind,
  estimateDataUrlBytes,
  fileExtension,
  formatBytes,
  isDangerousExtension,
  isSafeAttachmentUrl,
  readChatAttachmentWithProgress,
  readTextPreview,
  triggerAttachmentDownload,
  validateAttachmentList,
  validateAttachmentMeta,
  validateChatAttachment,
  validateChatAttachmentBatch,
  validateStatusMedia,
  type ChatAttachmentLimits,
} from '../chatMedia';

const PNG_DATA = 'data:image/png;base64,iVBORw0KGgo=';
const PDF_DATA = 'data:application/pdf;base64,JVBERi0xLjQ=';
const TXT_DATA = 'data:text/plain;base64,SGVsbG8gRXZlbnRIdWI=';

function expectCode(fn: () => unknown, code: string): void {
  try {
    fn();
  } catch (err) {
    expect(err).toBeInstanceOf(ChatAttachmentError);
    expect((err as ChatAttachmentError).code).toBe(code);
    return;
  }
  throw new Error(`Expected ChatAttachmentError(${code})`);
}

describe('chatMedia — file classification & allow-listing', () => {
  it('classifies allowed images, videos and documents', () => {
    expect(classifyChatAttachment({ name: 'photo.png', type: 'image/png', size: 10 })).toEqual({
      kind: 'image',
      mime: 'image/png',
      extension: 'png',
    });
    expect(classifyChatAttachment({ name: 'clip.MP4', type: 'video/mp4', size: 10 })).toEqual({
      kind: 'video',
      mime: 'video/mp4',
      extension: 'mp4',
    });
    expect(classifyChatAttachment({ name: 'clip.webm', type: 'video/webm', size: 10 }).kind).toBe(
      'video',
    );
    for (const [name, mime] of [
      ['brief.pdf', 'application/pdf'],
      ['letter.doc', 'application/msword'],
      ['letter.docx', 'application/vnd.openxmlformats-officedocument.wordprocessingml.document'],
      ['sheet.xls', 'application/vnd.ms-excel'],
      ['sheet.xlsx', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'],
      ['deck.ppt', 'application/vnd.ms-powerpoint'],
      ['deck.pptx', 'application/vnd.openxmlformats-officedocument.presentationml.presentation'],
      ['notes.txt', 'text/plain'],
      ['rows.csv', 'text/csv'],
      ['rows-2.csv', 'application/vnd.ms-excel'],
      ['notes-2.txt', ''],
    ] as const) {
      const result = classifyChatAttachment({ name, type: mime, size: 10 });
      expect(result.kind, name).toBe('document');
    }
  });

  it('rejects dangerous executable, script, markup and macro extensions', () => {
    for (const name of [
      'virus.exe',
      'run.bat',
      'script.ps1',
      'page.html',
      'vector.svg',
      'macro.docm',
      'macro.xlsm',
      'slides.pptm',
      'archive.zip',
      'photo.png.exe',
      'UPPER.EXE',
      'path/to/tool.msi',
    ]) {
      expect(isDangerousExtension(name), name).toBe(true);
      expectCode(() => classifyChatAttachment({ name, type: '', size: 10 }), 'dangerous');
    }
    expect(DANGEROUS_EXTENSIONS.has('exe')).toBe(true);
    expect(isDangerousExtension('highlife-night-brief.pdf')).toBe(false);
    expect(isDangerousExtension('v1.2.csv')).toBe(false);
  });

  it('rejects unsupported and mismatched types', () => {
    expectCode(
      () => classifyChatAttachment({ name: 'notes.rtf', type: 'application/rtf', size: 10 }),
      'unsupported',
    );
    expectCode(() => classifyChatAttachment({ name: '', type: 'image/png', size: 10 }), 'unsupported');
    expectCode(
      () => classifyChatAttachment({ name: 'photo.png', type: 'text/html', size: 10 }),
      'mismatch',
    );
    expectCode(
      () => classifyChatAttachment({ name: 'pic.png', type: 'image/jpeg', size: 10 }),
      'mismatch',
    );
    expectCode(
      () => classifyChatAttachment({ name: 'clip.mp4', type: 'image/png', size: 10 }),
      'mismatch',
    );
    expectCode(
      () => classifyChatAttachment({ name: 'brief.pdf', type: 'application/x-msdownload', size: 10 }),
      'mismatch',
    );
  });

  it('enforces per-kind sizes and configurable limits', () => {
    expectCode(
      () => validateChatAttachment({ name: 'empty.png', type: 'image/png', size: 0 }),
      'empty',
    );
    expectCode(
      () =>
        validateChatAttachment({
          name: 'huge.png',
          type: 'image/png',
          size: CHAT_ATTACHMENT_LIMITS.maxImageBytes + 1,
        }),
      'too-large',
    );
    expectCode(
      () =>
        validateChatAttachment({
          name: 'huge.mp4',
          type: 'video/mp4',
          size: CHAT_ATTACHMENT_LIMITS.maxVideoBytes + 1,
        }),
      'too-large',
    );
    expectCode(
      () =>
        validateChatAttachment({
          name: 'huge.pdf',
          type: 'application/pdf',
          size: CHAT_ATTACHMENT_LIMITS.maxDocumentBytes + 1,
        }),
      'too-large',
    );
    // Limits are configurable and passed through.
    const custom: ChatAttachmentLimits = { ...CHAT_ATTACHMENT_LIMITS, maxImageBytes: 50 };
    expectCode(
      () => validateChatAttachment({ name: 'small.png', type: 'image/png', size: 60 }, custom),
      'too-large',
    );
    expect(
      validateChatAttachment({ name: 'ok.png', type: 'image/png', size: 40 }, custom).kind,
    ).toBe('image');
  });

  it('enforces batch file-count and combined-size budgets', () => {
    const files = [
      { name: 'a.png', type: 'image/png', size: 1000 },
      { name: 'b.pdf', type: 'application/pdf', size: 2000 },
    ];
    expect(validateChatAttachmentBatch(files).map((f) => f.kind)).toEqual(['image', 'document']);

    const tooMany = Array.from({ length: CHAT_ATTACHMENT_LIMITS.maxFilesPerMessage + 1 }, (_, i) => ({
      name: `img-${i}.png`,
      type: 'image/png',
      size: 10,
    }));
    expectCode(() => validateChatAttachmentBatch(tooMany), 'too-many');
    expectCode(
      () => validateChatAttachmentBatch([files[0]], Array.from({ length: 10 }, () => ({ size: 1 }))),
      'too-many',
    );

    const heavy = [
      { name: 'big1.mp4', type: 'video/mp4', size: CHAT_ATTACHMENT_LIMITS.maxVideoBytes },
      { name: 'big2.mp4', type: 'video/mp4', size: CHAT_ATTACHMENT_LIMITS.maxVideoBytes },
      { name: 'big3.mp4', type: 'video/mp4', size: CHAT_ATTACHMENT_LIMITS.maxVideoBytes },
    ];
    expectCode(() => validateChatAttachmentBatch(heavy), 'combined-too-large');
    expectCode(
      () => validateChatAttachmentBatch([files[0]], [{ size: CHAT_ATTACHMENT_LIMITS.maxCombinedBytes }]),
      'combined-too-large',
    );
  });

  it('rejects a dangerous file inside a multi-select batch', () => {
    expectCode(
      () =>
        validateChatAttachmentBatch([
          { name: 'ok.png', type: 'image/png', size: 10 },
          { name: 'evil.exe', type: 'application/octet-stream', size: 10 },
        ]),
      'dangerous',
    );
  });
});

describe('chatMedia — attachment URL & metadata validation (backend style)', () => {
  it('allows only allow-listed data URLs and bundled seed paths', () => {
    expect(isSafeAttachmentUrl(PNG_DATA)).toBe(true);
    expect(isSafeAttachmentUrl('data:image/jpeg;base64,AAAA')).toBe(true);
    expect(isSafeAttachmentUrl('data:video/mp4;base64,AAAA')).toBe(true);
    expect(isSafeAttachmentUrl(PDF_DATA)).toBe(true);
    expect(isSafeAttachmentUrl('data:text/plain;base64,SGk=')).toBe(true);
    expect(isSafeAttachmentUrl('/seed/images/social-party-group.webp')).toBe(true);
    expect(isSafeAttachmentUrl('/seed/videos/social-concert-stage.mp4')).toBe(true);
    expect(isSafeAttachmentUrl('/seed/docs/highlife-night-brief.pdf')).toBe(true);
    expect(isSafeAttachmentUrl('/seed/docs/highlife-night-schedule.csv?x=1')).toBe(true);

    // Dangerous or unexpected schemes never pass.
    expect(isSafeAttachmentUrl('javascript:alert(1)')).toBe(false);
    expect(isSafeAttachmentUrl('data:text/html,<script>alert(1)</script>')).toBe(false);
    expect(isSafeAttachmentUrl('data:image/svg+xml;base64,AAAA')).toBe(false);
    expect(isSafeAttachmentUrl('https://example.com/photo.png')).toBe(false);
    expect(isSafeAttachmentUrl('blob:https://example.com/123')).toBe(false);
    expect(isSafeAttachmentUrl('/seed/images/../secret.png')).toBe(false);
    expect(isSafeAttachmentUrl('/seed/images/photo.exe')).toBe(false);
    expect(isSafeAttachmentUrl('/seed/docs/evil.html')).toBe(false);
    expect(isSafeAttachmentUrl('/seed/other/file.pdf')).toBe(false);
    expect(isSafeAttachmentUrl('')).toBe(false);
  });

  it('validates attachment meta against declaration, name, URL and size', () => {
    const ok = validateAttachmentMeta({
      id: 'att-1',
      name: 'brief.pdf',
      url: PDF_DATA,
      kind: 'document',
      mime: 'application/pdf',
      size: 1200,
    });
    expect(ok).toEqual({
      id: 'att-1',
      name: 'brief.pdf',
      url: PDF_DATA,
      kind: 'document',
      mime: 'application/pdf',
      size: 1200,
    });

    expectCode(
      () => validateAttachmentMeta({ name: 'x.exe', url: PDF_DATA, kind: 'document', mime: 'application/pdf', size: 10 }),
      'dangerous',
    );
    expectCode(
      () => validateAttachmentMeta({ name: 'photo.png', url: 'javascript:alert(1)', kind: 'image', mime: 'image/png', size: 10 }),
      'unsafe-url',
    );
    expectCode(
      () => validateAttachmentMeta({ name: 'photo.png', url: PNG_DATA, kind: 'video', mime: 'image/png', size: 10 }),
      'mismatch',
    );
    expectCode(
      () => validateAttachmentMeta({ name: 'photo.png', url: PNG_DATA, kind: 'image', mime: 'image/jpeg', size: 10 }),
      'mismatch',
    );
    expectCode(
      () => validateAttachmentMeta({ name: 'brief.pdf', url: 'data:text/html;base64,AAAA', kind: 'document', mime: 'application/pdf', size: 10 }),
      'unsafe-url',
    );
    expectCode(
      () => validateAttachmentMeta({ name: 'brief.pdf', url: 'data:application/pdf;base64,AAAA', kind: 'document', mime: 'text/html', size: 10 }),
      'mismatch',
    );
    expectCode(
      () => validateAttachmentMeta({ name: 'brief.pdf', url: PDF_DATA, kind: 'document', mime: 'application/pdf', size: 0 }),
      'empty',
    );
    expectCode(
      () => validateAttachmentMeta({ name: 'brief.pdf', url: '/seed/images/x.png', kind: 'document', mime: 'application/pdf', size: 10 }),
      'mismatch',
    );
    expectCode(
      () => validateAttachmentMeta({ name: 'x.pdf', url: PDF_DATA, kind: 'document', mime: 'application/pdf', size: 10_000_000_000 }),
      'too-large',
    );
  });

  it('validates attachment lists for count and combined size', () => {
    const two = validateAttachmentList([
      { name: 'a.png', url: PNG_DATA, kind: 'image', mime: 'image/png', size: 100 },
      { name: 'b.pdf', url: PDF_DATA, kind: 'document', mime: 'application/pdf', size: 200 },
    ]);
    expect(two).toHaveLength(2);
    expect(two[0].id).toMatch(/^att-/);
    expect(validateAttachmentList(undefined)).toEqual([]);
    expectCode(() => validateAttachmentList('nope'), 'unsupported');
    expectCode(
      () => validateAttachmentList(Array.from({ length: 11 }, () => ({ name: 'a.png', url: PNG_DATA, kind: 'image', mime: 'image/png', size: 1 }))),
      'too-many',
    );
    expectCode(
      () =>
        validateAttachmentList([
          { name: 'a.mp4', url: 'data:video/mp4;base64,AAAA', kind: 'video', mime: 'video/mp4', size: 45_000_000 },
          { name: 'b.mp4', url: 'data:video/mp4;base64,BBBB', kind: 'video', mime: 'video/mp4', size: 45_000_000 },
          { name: 'c.mp4', url: 'data:video/mp4;base64,CCCC', kind: 'video', mime: 'video/mp4', size: 45_000_000 },
        ]),
      'combined-too-large',
    );
  });

  it('validates status media as image or video only', () => {
    expect(() =>
      validateStatusMedia({ name: 'story.png', mime: 'image/png', size: 100, kind: 'image', url: PNG_DATA }),
    ).not.toThrow();
    expect(() =>
      validateStatusMedia({ name: 'clip.mp4', mime: 'video/mp4', size: 100, kind: 'video', url: 'data:video/mp4;base64,AAAA' }),
    ).not.toThrow();
    expectCode(
      () => validateStatusMedia({ name: 'brief.pdf', mime: 'application/pdf', size: 100, kind: 'image', url: PDF_DATA }),
      'mismatch',
    );
    expectCode(
      () => validateStatusMedia({ name: 'story.png', mime: 'image/png', size: 100, kind: 'video', url: PNG_DATA }),
      'mismatch',
    );
    expectCode(
      () => validateStatusMedia({ name: 'story.png', mime: 'image/png', size: 100, kind: 'image', url: 'https://evil.test/x.png' }),
      'unsafe-url',
    );
    expectCode(
      () => validateStatusMedia({ name: 'story.png', mime: 'image/png', size: 100, kind: 'image', url: 'data:image/jpeg;base64,AAAA' }),
      'mismatch',
    );
    expectCode(
      () => validateStatusMedia({ name: 'story.png', mime: 'image/png', size: 0, kind: 'image', url: PNG_DATA }),
      'empty',
    );
  });
});

describe('chatMedia — reading, preview & download helpers', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('reads allowed files with progress and rejects dangerous files before reading', async () => {
    const progress: number[] = [];
    const file = new File(['hello'], 'note.txt', { type: 'text/plain' });
    const attachment = await readChatAttachmentWithProgress(file, (percent) => progress.push(percent));
    expect(attachment.name).toBe('note.txt');
    expect(attachment.kind).toBe('document');
    expect(attachment.mime).toBe('text/plain');
    expect(attachment.size).toBe(5);
    expect(attachment.url.startsWith('data:text/plain')).toBe(true);
    expect(progress[0]).toBe(0);
    expect(progress[progress.length - 1]).toBe(100);

    await expect(
      readChatAttachmentWithProgress(new File(['bad'], 'bad.exe', { type: 'application/octet-stream' })),
    ).rejects.toMatchObject({ code: 'dangerous' });
  });

  it('decodes safe text previews and rejects unsafe URLs', async () => {
    expect(await readTextPreview(TXT_DATA)).toBe('Hello EventHub');
    expect(await readTextPreview('data:text/plain,plain%20text')).toBe('plain text');
    const long = await readTextPreview(`data:text/plain,${'a'.repeat(60)}`, 20);
    expect(long.endsWith('…')).toBe(true);
    await expect(readTextPreview('data:text/html,<b>hi</b>')).rejects.toMatchObject({
      code: 'unsafe-url',
    });
    await expect(readTextPreview('javascript:alert(1)')).rejects.toBeInstanceOf(ChatAttachmentError);
  });

  it('classifies document previews without executing unknown office files', () => {
    expect(documentPreviewKind({ name: 'a.pdf', mime: 'application/pdf' })).toBe('pdf');
    expect(documentPreviewKind({ name: 'a.txt', mime: 'text/plain' })).toBe('text');
    expect(documentPreviewKind({ name: 'a.csv', mime: 'text/csv' })).toBe('text');
    expect(documentPreviewKind({ name: 'a.docx', mime: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document' })).toBe('none');
    expect(documentPreviewKind({ name: 'a.pptx', mime: 'application/vnd.openxmlformats-officedocument.presentationml.presentation' })).toBe('none');
    expect(documentPreviewKind({ name: 'a.xlsx', mime: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' })).toBe('none');
  });

  it('labels types and sizes and estimates data URL bytes', () => {
    expect(attachmentTypeLabel({ name: 'brief.pdf', mime: 'application/pdf', kind: 'document' })).toBe('PDF document');
    expect(attachmentTypeLabel({ name: 'cv.docx', mime: '', kind: 'document' })).toBe('Word document');
    expect(attachmentTypeLabel({ name: 'sheet.csv', mime: '', kind: 'document' })).toBe('CSV spreadsheet');
    expect(attachmentTypeLabel({ name: 'deck.pptx', mime: '', kind: 'document' })).toBe('PowerPoint presentation');
    expect(attachmentTypeLabel({ name: 'photo.png', mime: 'image/png', kind: 'image' })).toBe('Image');
    expect(fileExtension('path/to/File.PDF')).toBe('pdf');
    expect(fileExtension('noext')).toBe('');
    expect(formatBytes(500)).toBe('500 B');
    expect(formatBytes(1500)).toBe('2 KB');
    expect(formatBytes(2_500_000)).toBe('2.5 MB');
    expect(estimateDataUrlBytes('data:text/plain;base64,SGVsbG8=')).toBe(5);
    expect(estimateDataUrlBytes('data:text/plain,Hi')).toBe(2);
    expect(estimateDataUrlBytes('/seed/docs/a.pdf')).toBe('/seed/docs/a.pdf'.length);
  });

  it('triggers downloads through a temporary anchor and removes it', () => {
    const click = vi
      .spyOn(HTMLAnchorElement.prototype, 'click')
      .mockImplementation(function (this: HTMLAnchorElement) {
        expect(this.download).toBe('brief.pdf');
        expect(this.rel).toBe('noopener');
        expect(this.href).toContain('/seed/docs/highlife-night-brief.pdf');
      });
    triggerAttachmentDownload({ url: '/seed/docs/highlife-night-brief.pdf', name: 'brief.pdf' });
    expect(click).toHaveBeenCalledTimes(1);
    expect(document.querySelectorAll('a[download]')).toHaveLength(0);
  });
});
