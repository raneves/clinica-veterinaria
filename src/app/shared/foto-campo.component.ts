// Campo de foto para formulários reativos (formControlName). O valor é o id do arquivo na API (ou null = sem foto).
// Ao escolher a imagem: corrige a rotação, reduz o tamanho, remove os metadados (EXIF/GPS) e envia na hora.
// O cadastro só passa a usar a foto nova quando o formulário é salvo. "Remover" volta para a foto padrão.
import { ChangeDetectionStrategy, Component, ElementRef, computed, forwardRef, inject, input, signal, viewChild } from '@angular/core';
import { ControlValueAccessor, NG_VALUE_ACCESSOR } from '@angular/forms';
import { MatButtonModule } from '@angular/material/button';
import { MatIconModule } from '@angular/material/icon';
import { MatProgressBarModule } from '@angular/material/progress-bar';
import { ArquivoService, CategoriaArquivo, prepararImagem } from '../core/api/arquivo.service';
import { mensagemDeErro } from '../core/util/http-error';
import { AvatarComponent, TipoAvatar } from './avatar.component';

@Component({
  selector: 'app-foto-campo',
  imports: [MatButtonModule, MatIconModule, MatProgressBarModule, AvatarComponent],
  providers: [{ provide: NG_VALUE_ACCESSOR, useExisting: forwardRef(() => FotoCampoComponent), multi: true }],
  template: `
    <div class="foto-campo" [class.desabilitado]="desabilitado()">
      <button type="button" class="miniatura" (click)="escolher()" [disabled]="desabilitado() || enviando()"
              [attr.aria-label]="valor() ? 'Trocar ' + rotuloMinusculo() : 'Adicionar ' + rotuloMinusculo()">
        <app-avatar [fotoId]="valor()" [tipo]="tipo()" [tamanho]="tamanho()" [nome]="nome()" />
        @if (!desabilitado()) { <span class="camera" aria-hidden="true"><mat-icon>photo_camera</mat-icon></span> }
      </button>
      <div class="info">
        <span class="rotulo">{{ rotulo() }}</span>
        <span class="dica">{{ dica() }}</span>
        @if (!desabilitado()) {
          <div class="botoes">
            <button mat-stroked-button type="button" (click)="escolher()" [disabled]="enviando()">
              <mat-icon>{{ valor() ? 'swap_horiz' : 'add_a_photo' }}</mat-icon>{{ valor() ? 'Trocar' : 'Adicionar' }}
            </button>
            @if (valor()) { <button mat-button type="button" (click)="remover()" [disabled]="enviando()"><mat-icon>delete_outline</mat-icon>Remover</button> }
          </div>
        }
        @if (enviando()) { <mat-progress-bar mode="indeterminate" aria-label="Enviando imagem" /> }
        @if (erro()) { <span class="erro" role="alert">{{ erro() }}</span> }
      </div>
      <input #seletor type="file" [accept]="tipo() === 'logo' ? 'image/png,image/jpeg,image/webp' : 'image/*'" hidden (change)="aoEscolher($event)">
    </div>
  `,
  styles: [`
    :host { display: block; }
    .foto-campo { display: flex; align-items: center; gap: 16px; flex-wrap: wrap; }
    .miniatura { position: relative; padding: 0; border: 0; background: none; cursor: pointer; border-radius: 50%; line-height: 0; }
    .miniatura:disabled { cursor: default; }
    .miniatura:focus-visible { outline: 3px solid var(--pv-primary-300); outline-offset: 3px; }
    .camera { position: absolute; right: -2px; bottom: -2px; width: 28px; height: 28px; border-radius: 50%; display: inline-flex; align-items: center; justify-content: center;
      background: var(--pv-primary-700); color: #fff; box-shadow: 0 0 0 2px #fff; mat-icon { font-size: 16px; width: 16px; height: 16px; } }
    .info { display: flex; flex-direction: column; gap: 4px; min-width: 200px; flex: 1; }
    .rotulo { font-weight: 600; font-size: 14px; }
    .dica { color: var(--pv-text-muted); font-size: 12.5px; }
    .botoes { display: flex; flex-wrap: wrap; gap: 8px; margin-top: 4px; }
    .erro { color: var(--pv-danger-fg); font-size: 12.5px; }
    mat-progress-bar { max-width: 260px; }
  `],
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class FotoCampoComponent implements ControlValueAccessor {
  readonly tipo = input<TipoAvatar>('pessoa');
  readonly rotulo = input('Foto');
  readonly dica = input('Opcional. JPG, PNG ou foto da câmera; a imagem é reduzida antes de enviar.');
  readonly tamanho = input(88);
  /** Nome da pessoa ou do animal, para o texto alternativo. */
  readonly nome = input('');

  private readonly arquivos = inject(ArquivoService);
  private readonly seletor = viewChild.required<ElementRef<HTMLInputElement>>('seletor');

  protected readonly valor = signal<string | null>(null);
  protected readonly desabilitado = signal(false);
  protected readonly enviando = signal(false);
  protected readonly erro = signal('');
  protected readonly rotuloMinusculo = computed(() => this.rotulo().toLowerCase());

  private aoMudar: (v: string | null) => void = () => undefined;
  private aoTocar: () => void = () => undefined;

  writeValue(v: string | null | undefined): void { this.valor.set(v || null); this.erro.set(''); }
  registerOnChange(fn: (v: string | null) => void): void { this.aoMudar = fn; }
  registerOnTouched(fn: () => void): void { this.aoTocar = fn; }
  setDisabledState(d: boolean): void { this.desabilitado.set(d); }

  protected escolher(): void { this.seletor().nativeElement.click(); }

  protected async aoEscolher(ev: Event): Promise<void> {
    const input = ev.target as HTMLInputElement;
    const arquivo = input.files?.[0];
    input.value = ''; // permite escolher o mesmo arquivo de novo
    if (!arquivo) return;
    this.erro.set('');
    if (!arquivo.type.startsWith('image/') && !/\.(hei[cf]|jpe?g|png|webp)$/i.test(arquivo.name)) { this.erro.set('Escolha um arquivo de imagem.'); return; }
    this.enviando.set(true);
    const categoria: CategoriaArquivo = this.tipo() === 'logo' ? 'logo' : 'foto';
    let imagem: Blob;
    try {
      imagem = await prepararImagem(arquivo, categoria === 'logo' ? 600 : 800, categoria === 'logo' ? 'image/png' : 'image/jpeg');
    } catch {
      this.enviando.set(false);
      this.erro.set('Não foi possível abrir esta imagem. Tente uma foto JPG ou PNG.');
      return;
    }
    const nome = arquivo.name.replace(/\.[^.]+$/, '') + (categoria === 'logo' ? '.png' : '.jpg');
    this.arquivos.enviar(imagem, categoria, nome).subscribe({
      next: info => { this.enviando.set(false); this.valor.set(info.id); this.aoMudar(info.id); this.aoTocar(); },
      error: e => { this.enviando.set(false); this.erro.set(mensagemDeErro(e, 'Não foi possível enviar a imagem.')); },
    });
  }

  protected remover(): void {
    this.valor.set(null);
    this.erro.set('');
    this.aoMudar(null);
    this.aoTocar();
  }
}
