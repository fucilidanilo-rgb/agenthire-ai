
import {
  Component,
  Output,
  EventEmitter,
  ViewChild,
  ElementRef,
  ChangeDetectorRef,
  inject
} from '@angular/core';

import { FormsModule } from '@angular/forms';
import { NgIf, NgClass } from '@angular/common';

export interface CandidateProfile {
  source: 'pdf' | 'linkedin' | 'manual' | null;
  text: string;
  fileName?: string;
  linkedinUrl?: string;
  isReady: boolean;
}

@Component({
  selector: 'app-candidate-profile-input',
  standalone: true,
  imports: [FormsModule, NgIf, NgClass],
  templateUrl: './candidate-profile-input.html',
  styleUrl: './candidate-profile-input.scss',
})
export class CandidateProfileInputComponent {

  @Output() profileChange = new EventEmitter<CandidateProfile>();
  @ViewChild('fileInput') fileInputRef!: ElementRef<HTMLInputElement>;

  private cdr = inject(ChangeDetectorRef);
  private pdfReadId = 0;

  manualText = '';
  linkedinUrl = '';
  pdfFileName = '';
  pdfMockText = '';
  pdfError = '';
  isDragOver = false;
  isReadingPdf = false;

  get activeSource(): 'pdf' | 'linkedin' | 'manual' | null {
    if (this.manualText.trim()) return 'manual';
    if (this.pdfFileName) return 'pdf';
    if (this.linkedinUrl.trim()) return 'linkedin';
    return null;
  }

  get resolvedText(): string {
    if (this.manualText.trim()) return this.manualText;
    if (this.pdfFileName) return this.pdfMockText;
    if (this.linkedinUrl.trim()) return this.buildLinkedinMock();
    return '';
  }

  get isReady(): boolean {
    if (this.isReadingPdf) return false;
    return this.activeSource !== null &&
      this.resolvedText.trim().length > 0;
  }

  get sourceLabel(): string {
    switch (this.activeSource) {
      case 'pdf': return 'CV PDF';
      case 'linkedin': return 'LinkedIn';
      case 'manual': return 'Testo manuale';
      default: return '—';
    }
  }

  private buildLinkedinMock(): string {
    return `[Profilo LinkedIn] ${this.linkedinUrl}\n\nSoftware Engineer con esperienza in sviluppo frontend e backend. Competenze in React, TypeScript, Angular, Node.js, Docker. Appassionato di prodotto e metodologie agili.`;
  }

  private emit(): void {
    this.profileChange.emit({
      source: this.activeSource,
      text: this.resolvedText,
      fileName: this.pdfFileName || undefined,
      linkedinUrl: this.linkedinUrl.trim() || undefined,
      isReady: this.isReady,
    });

    this.cdr.markForCheck();
  }

  onManualChange(): void {
    this.emit();
  }

  onLinkedinChange(): void {
    this.emit();
  }

  triggerFileInput(): void {
    this.fileInputRef.nativeElement.click();
  }

  onDropzoneClick(): void {
    if (!this.pdfFileName && !this.isReadingPdf) {
      this.triggerFileInput();
    }
  }

  onFileInputChange(event: Event): void {
    const input = event.target as HTMLInputElement;
    const file = input.files?.[0];

    if (file) void this.handleFile(file);

    input.value = '';
  }

  onDragOver(event: DragEvent): void {
    event.preventDefault();
    this.isDragOver = true;
  }

  onDragLeave(event: DragEvent): void {
    const target = event.relatedTarget as Node | null;
    const zone = event.currentTarget as HTMLElement;

    if (!zone.contains(target)) {
      this.isDragOver = false;
    }
  }

  onDrop(event: DragEvent): void {
    event.preventDefault();
    this.isDragOver = false;

    const file = event.dataTransfer?.files[0];

    if (file) void this.handleFile(file);
  }

  private async handleFile(file: File): Promise<void> {

    const readId = ++this.pdfReadId;

    this.pdfError = '';
    this.pdfFileName = '';
    this.pdfMockText = '';
    this.isReadingPdf = false;

    const isPdf =
      file.name.toLowerCase().endsWith('.pdf') ||
      file.type === 'application/pdf';

    if (!isPdf) {
      this.pdfError = 'Formato non supportato. Carica un file .pdf.';
      this.emit();
      return;
    }

    if (file.size > 10 * 1024 * 1024) {
      this.pdfError = 'Il PDF supera il limite di 10 MB.';
      this.emit();
      return;
    }

    this.pdfFileName = file.name;
    this.isReadingPdf = true;
    this.emit();

    let loadingTask:
      ReturnType<typeof import('pdfjs-dist')['getDocument']> |
      undefined;

    try {

      const pdfjs = await import('pdfjs-dist');

      pdfjs.GlobalWorkerOptions.workerSrc =
        new URL('pdf.worker.min.mjs', document.baseURI).href;

      const arrayBuffer = await file.arrayBuffer();

      loadingTask = pdfjs.getDocument({
        data: new Uint8Array(arrayBuffer)
      });

      const pdf = await loadingTask.promise;

      if (pdf.numPages > 50) {
        throw new Error('PDF_TOO_LONG');
      }

      const pages: string[] = [];

      for (let pageNumber = 1;
           pageNumber <= pdf.numPages;
           pageNumber++) {

        if (readId !== this.pdfReadId) return;

        const page = await pdf.getPage(pageNumber);
        const content = await page.getTextContent();

        const pageText = content.items
          .map(item =>
            'str' in item
              ? item.str + (item.hasEOL ? '\n' : ' ')
              : ''
          )
          .join('');

        pages.push(pageText);
      }

      if (readId !== this.pdfReadId) return;

      const extractedText = pages.join('\n\n').trim();

      if (!extractedText) {
        this.pdfError =
          'Nessun testo rilevato. Usa un PDF con testo selezionabile oppure incolla il CV manualmente.';

        this.pdfFileName = '';
        return;
      }

      this.pdfMockText = extractedText;

    } catch (error) {

      if (readId !== this.pdfReadId) return;

      this.pdfFileName = '';
      this.pdfMockText = '';

      if (error instanceof Error &&
          error.message === 'PDF_TOO_LONG') {
        this.pdfError = 'Il PDF supera il limite di 50 pagine.';
      } else {
        this.pdfError =
          'Impossibile leggere il PDF. Verifica che il file non sia danneggiato o protetto da password.';
      }

    } finally {

      if (loadingTask) {
        try {
          await loadingTask.destroy();
        } catch {
          // Pulizia delle risorse PDF.
        }
      }

      if (readId === this.pdfReadId) {
        this.isReadingPdf = false;
        this.emit();
      }
    }
  }

  removePdf(): void {
    this.pdfReadId++;
    this.pdfFileName = '';
    this.pdfMockText = '';
    this.pdfError = '';
    this.isReadingPdf = false;
    this.emit();
  }
}
