import { HttpClient } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { Observable, catchError, concatMap, from, map, of, shareReplay, tap, toArray } from 'rxjs';
import { environment } from '../../../environments/environment';

/** foto: responsável, paciente e usuário · logo: logomarca da clínica (RF-41) · exame: resultado de exame (RF-50). */
export type CategoriaArquivo = 'foto' | 'logo' | 'exame' | 'tcle';

export interface ArquivoInfo {
  id: string; categoria: CategoriaArquivo; nome: string; tipo: string; tamanho: number;
  enviadoPor: { id: number; nome: string }; enviadoEm: string;
}

/**
 * Envio e leitura de arquivos. O conteúdo exige sessão (o token vai no cabeçalho), por isso as imagens são baixadas
 * com o HttpClient e mostradas como `blob:`; cada id é baixado uma vez por sessão (o conteúdo de um id nunca muda).
 */
@Injectable({ providedIn: 'root' })
export class ArquivoService {
  private readonly http = inject(HttpClient);
  private readonly api = `${environment.apiUrl}/arquivos`;
  private readonly cache = new Map<string, Observable<string | null>>();

  /** Envia o arquivo (corpo binário). A API confere o tipo real e o tamanho máximo da categoria. */
  enviar(arquivo: Blob, categoria: CategoriaArquivo, nome: string): Observable<ArquivoInfo> {
    return this.http.post<ArquivoInfo>(this.api, arquivo, {
      params: { categoria, nome },
      headers: { 'Content-Type': arquivo.type || 'application/octet-stream' },
    }).pipe(tap(info => this.cache.set(info.id, of(URL.createObjectURL(arquivo)).pipe(shareReplay(1)))));
  }

  /** Endereço local (`blob:`) do conteúdo, ou `null` se não foi possível baixar. */
  url(id: string): Observable<string | null> {
    let obs = this.cache.get(id);
    if (!obs) {
      obs = this.http.get(`${this.api}/${encodeURIComponent(id)}/conteudo`, { responseType: 'blob' }).pipe(
        map(b => URL.createObjectURL(b)),
        catchError(() => { this.cache.delete(id); return of(null); }),
        shareReplay(1),
      );
      this.cache.set(id, obs);
    }
    return obs;
  }

  /**
   * RF-50: envia resultados de exames, um por vez. PDF vai como está (até 20 MB); foto de laudo é reduzida e regravada.
   * Erro de arquivo inválido chega como `Error` com a mensagem para o usuário.
   */
  enviarResultados(arquivos: File[]): Observable<ArquivoInfo[]> {
    return from(arquivos).pipe(
      concatMap(f => from(prepararResultado(f)).pipe(concatMap(({ blob, nome }) => this.enviar(blob, 'exame', nome)))),
      toArray(),
    );
  }

  /** RF-29: envia o TCLE assinado (PDF ou imagem, até 20 MB). */
  enviarTcle(arquivo: File): Observable<ArquivoInfo> {
    return from(prepararResultado(arquivo)).pipe(concatMap(({ blob, nome }) => this.enviar(blob, 'tcle', nome)));
  }

  /** Abre o arquivo em outra aba (PDF ou imagem). A aba é aberta já no clique, para o navegador não bloquear. */
  abrir(id: string, nome = 'arquivo'): void {
    const janela = window.open('', '_blank');
    this.url(id).subscribe(u => {
      if (!u) { janela?.close(); return; }
      if (janela) { janela.location.href = u; return; }
      const a = document.createElement('a');
      a.href = u; a.download = nome; a.click();
    });
  }
}

/**
 * Prepara a imagem escolhida: corrige a rotação da câmera, reduz para no máximo `lado` px e regrava o arquivo.
 * Regravar também remove os metadados da foto (EXIF, inclusive localização GPS), o que é bom para a LGPD.
 * Aceita qualquer imagem que o navegador abra (inclusive HEIC no iPhone/iPad); a saída é JPEG ou PNG.
 */
export async function prepararImagem(arquivo: File, lado = 800, formato: 'image/jpeg' | 'image/png' = 'image/jpeg'): Promise<Blob> {
  const bitmap = await createImageBitmap(arquivo, { imageOrientation: 'from-image' });
  const escala = Math.min(1, lado / Math.max(bitmap.width, bitmap.height));
  const canvas = document.createElement('canvas');
  canvas.width = Math.max(1, Math.round(bitmap.width * escala));
  canvas.height = Math.max(1, Math.round(bitmap.height * escala));
  const ctx = canvas.getContext('2d')!;
  if (formato === 'image/jpeg') { ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, canvas.width, canvas.height); }
  ctx.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
  bitmap.close();
  return new Promise((ok, falha) => canvas.toBlob(b => (b ? ok(b) : falha(new Error('Não foi possível processar a imagem.'))), formato, 0.86));
}

const LIMITE_RESULTADO = 20 * 1024 * 1024;
const ehPdf = (f: File) => f.type === 'application/pdf' || /\.pdf$/i.test(f.name);

/** PDF: confere o tamanho. Imagem: reduz para no máximo 2400 px (legível para laudos) e regrava em JPEG. */
async function prepararResultado(f: File): Promise<{ blob: Blob; nome: string }> {
  if (ehPdf(f)) {
    if (f.size > LIMITE_RESULTADO) throw new Error(`${f.name} passa de 20 MB.`);
    return { blob: f.type ? f : new Blob([f], { type: 'application/pdf' }), nome: f.name };
  }
  if (!f.type.startsWith('image/') && !/\.(hei[cf]|jpe?g|png|webp)$/i.test(f.name)) throw new Error(`${f.name}: envie PDF ou imagem.`);
  try {
    return { blob: await prepararImagem(f, 2400), nome: f.name.replace(/\.[^.]+$/, '') + '.jpg' };
  } catch {
    throw new Error(`Não foi possível abrir a imagem ${f.name}.`);
  }
}

/** "1,2 MB", "350 KB". */
export function tamanhoLegivel(bytes: number): string {
  if (bytes >= 1024 * 1024) return `${(bytes / 1024 / 1024).toLocaleString('pt-BR', { maximumFractionDigits: 1 })} MB`;
  return `${Math.max(1, Math.round(bytes / 1024))} KB`;
}
