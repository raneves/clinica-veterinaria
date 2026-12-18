// RF-50: resultados anexados a um exame (PDF ou imagem). Abre cada anexo em outra aba; permite anexar mais (inclusive
// depois de o atendimento ser validado, porque o resultado costuma chegar depois) e remover um anexo enviado por engano.
import { ChangeDetectionStrategy, Component, inject, input, output, signal } from '@angular/core';
import { MatButtonModule } from '@angular/material/button';
import { MatIconModule } from '@angular/material/icon';
import { MatProgressSpinnerModule } from '@angular/material/progress-spinner';
import { MatSnackBar } from '@angular/material/snack-bar';
import { MatTooltipModule } from '@angular/material/tooltip';
import { filter, switchMap } from 'rxjs';
import { ArquivoService, tamanhoLegivel } from '../../core/api/arquivo.service';
import { ExameService } from '../../core/api/prontuario.services';
import { AnexoExame, Exame } from '../../core/models/clinica.models';
import { mensagemDeFalha } from '../../core/util/http-error';
import { DialogosService } from '../dialogs/dialogos.service';

@Component({
  selector: 'app-anexos-exame',
  imports: [MatButtonModule, MatIconModule, MatProgressSpinnerModule, MatTooltipModule],
  templateUrl: './anexos-exame.component.html',
  styleUrl: './anexos-exame.component.css',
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
