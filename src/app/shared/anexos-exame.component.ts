// RF-50: resultados anexados a um exame (PDF ou imagem). Abre cada anexo em outra aba; permite anexar mais (inclusive
// depois de o atendimento ser validado, porque o resultado costuma chegar depois) e remover um anexo enviado por engano.
import { ChangeDetectionStrategy, Component, inject, input, output, signal } from '@angular/core';
import { MatButtonModule } from '@angular/material/button';
import { MatIconModule } from '@angular/material/icon';
import { MatProgressSpinnerModule } from '@angular/material/progress-spinner';
import { MatSnackBar } from '@angular/material/snack-bar';
import { MatTooltipModule } from '@angular/material/tooltip';
import { filter, switchMap } from 'rxjs';
import { ArquivoService, tamanhoLegivel } from '../core/api/arquivo.service';
import { ExameService } from '../core/api/prontuario.services';
import { AnexoExame, Exame } from '../core/models/clinica.models';
import { mensagemDeFalha } from '../core/util/http-error';
import { DialogosService } from './dialogs/dialogos.service';

@Component({
  selector: 'app-anexos-exame',
  imports: [MatButtonModule, MatIconModule, MatProgressSpinnerModule, MatTooltipModule],
  template: `
    <div class="anexos">
      @for (x of exame().anexos ?? []; track x.arquivoId) {
        <span class="anexo">
          <button type="button" class="abrir" (click)="abrir(x)" [matTooltip]="'Abrir · enviado por ' + x.enviadoPor.nome">
            <mat-icon>{{ x.tipo === 'application/pdf' ? 'picture_as_pdf' : 'image' }}</mat-icon><span class="nome">{{ x.nome }}</span><small>{{ tamanho(x.tamanho) }}</small>
          </button>
          @if (podeRemover()) {
            <button type="button" class="remover" (click)="remover(x)" [attr.aria-label]="'Remover anexo ' + x.nome" matTooltip="Remover anexo"><mat-icon>close</mat-icon></button>
          }
        </span>
      }
      @if (podeAnexar()) {
        <button mat-button type="button" class="anexar" (click)="seletor.click()" [disabled]="enviando()">
          @if (enviando()) { <mat-spinner diameter="16" /> } @else { <mat-icon>attach_file</mat-icon> }
          {{ enviando() ? 'Enviando…' : (exame().anexos?.length ? 'Anexar mais' : 'Anexar resultado') }}
        </button>
      }
      <input #seletor type="file" multiple accept="application/pdf,image/*" hidden (change)="aoEscolher($event)">
    </div>
  `,
  styles: [`
    :host { display: block; }
    .anexos { display: flex; flex-wrap: wrap; align-items: center; gap: 6px; margin-top: 6px; }
    .anexo { display: inline-flex; align-items: center; border: 1px solid var(--pv-border); border-radius: 999px; background: var(--pv-surface-alt); max-width: 100%; }
    .abrir { display: inline-flex; align-items: center; gap: 6px; padding: 3px 4px 3px 10px; border: 0; background: none; font: inherit; font-size: 12.5px; color: var(--pv-text); cursor: pointer; min-width: 0;
      mat-icon { font-size: 18px; width: 18px; height: 18px; color: var(--pv-primary-600); flex: none; }
      .nome { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; max-width: 220px; }
      small { color: var(--pv-text-subtle); flex: none; }
      &:hover .nome { text-decoration: underline; } }
    .remover { display: inline-flex; align-items: center; justify-content: center; width: 24px; height: 24px; margin-right: 3px; border: 0; border-radius: 50%; background: none; color: var(--pv-text-muted); cursor: pointer;
      mat-icon { font-size: 16px; width: 16px; height: 16px; } &:hover { background: var(--pv-danger-bg); color: var(--pv-danger); } }
    .anexar { --mat-button-text-container-height: 30px; font-size: 13px; mat-spinner { display: inline-block; margin-right: 6px; } }
  `],
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class AnexosExameComponent {
  readonly exame = input.required<Exame>();
  readonly podeAnexar = input(true);
  readonly podeRemover = input(true);
  /** Exame atualizado depois de anexar ou remover. */
  readonly alterado = output<Exame>();

  private readonly arquivos = inject(ArquivoService);
  private readonly exames = inject(ExameService);
  private readonly dialogos = inject(DialogosService);
  private readonly snack = inject(MatSnackBar);
  protected readonly enviando = signal(false);
  protected readonly tamanho = tamanhoLegivel;

  protected abrir(x: AnexoExame): void { this.arquivos.abrir(x.arquivoId, x.nome); }

  protected aoEscolher(ev: Event): void {
    const input = ev.target as HTMLInputElement;
    const lista = Array.from(input.files ?? []);
    input.value = '';
    if (!lista.length) return;
    this.enviando.set(true);
    this.arquivos.enviarResultados(lista).pipe(
      switchMap(infos => this.exames.anexar(this.exame().id, infos.map(i => i.id))),
    ).subscribe({
      next: e => {
        this.enviando.set(false);
        this.snack.open(lista.length === 1 ? 'Resultado anexado.' : `${lista.length} resultados anexados.`, 'Fechar', { duration: 3000 });
        this.alterado.emit(e);
      },
      error: e => { this.enviando.set(false); this.snack.open(mensagemDeFalha(e, 'Não foi possível anexar.'), 'Fechar', { duration: 7000 }); },
    });
  }

  protected remover(x: AnexoExame): void {
    this.dialogos.confirmar({
      titulo: 'Remover anexo', confirmar: 'Remover', perigo: true,
      mensagem: `Tirar ${x.nome} deste exame? Use quando o arquivo foi enviado por engano. A remoção fica registrada.`,
    }).pipe(filter(Boolean), switchMap(() => this.exames.removerAnexo(this.exame().id, x.arquivoId))).subscribe({
      next: e => { this.snack.open('Anexo removido.', 'Fechar', { duration: 3000 }); this.alterado.emit(e); },
      error: e => this.snack.open(mensagemDeFalha(e), 'Fechar', { duration: 7000 }),
    });
  }
}
