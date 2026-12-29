// RF-31 (casos marcados para relato e autorizados, com filtros) e RF-39 (exportação anonimizada para pesquisa).
import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { DatePipe } from '@angular/common';
import { toObservable, toSignal } from '@angular/core/rxjs-interop';
import { FormsModule } from '@angular/forms';
import { RouterLink } from '@angular/router';
import { MatButtonModule } from '@angular/material/button';
import { MatButtonToggleModule } from '@angular/material/button-toggle';
import { MatCardModule } from '@angular/material/card';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatIconModule } from '@angular/material/icon';
import { MatInputModule } from '@angular/material/input';
import { MatProgressBarModule } from '@angular/material/progress-bar';
import { MatSnackBar } from '@angular/material/snack-bar';
import { catchError, combineLatest, debounceTime, of, startWith, switchMap } from 'rxjs';
import { ArquivoService } from '../../core/api/arquivo.service';
import { RequisitosService } from '../../core/api/requisitos.service';
import { AuthService } from '../../core/auth/auth.service';
import { podeVerProntuario } from '../../core/auth/acesso';
import { CasoRelato } from '../../core/models/requisitos.models';
import { mensagemDeErro } from '../../core/util/http-error';
import { PageHeaderComponent } from '../../shared/page-header/page-header.component';
import { StatusBadgeComponent } from '../../shared/status-badge/status-badge.component';

@Component({
  selector: 'app-pesquisa',
  imports: [DatePipe, FormsModule, RouterLink, MatButtonModule, MatButtonToggleModule, MatCardModule, MatFormFieldModule, MatIconModule, MatInputModule, MatProgressBarModule, PageHeaderComponent, StatusBadgeComponent],
  templateUrl: './pesquisa.component.html',
  styleUrl: './pesquisa.component.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class PesquisaComponent {
  private readonly req = inject(RequisitosService);
  private readonly auth = inject(AuthService);
  private readonly arquivos = inject(ArquivoService);
  private readonly snack = inject(MatSnackBar);
  protected readonly q = signal('');
  protected readonly marcado = signal('');
  protected readonly autorizado = signal('');
  protected readonly tcle = signal('');
  protected readonly baixando = signal(false);
  /** Coordenação e pesquisador veem a lista, mas não abrem prontuário nem o termo assinado (RNF-04). */
  protected readonly verProntuario = computed(() => podeVerProntuario(this.auth.perfil()));
  protected readonly podeExportar = computed(() => ['pesquisador', 'coord', 'rt', 'admin'].includes(this.auth.perfil() ?? ''));

  protected readonly dados = toSignal(combineLatest([toObservable(this.q), toObservable(this.marcado), toObservable(this.autorizado), toObservable(this.tcle)]).pipe(
    debounceTime(250),
    switchMap(([q, marcado, autorizado, tcle]) => this.req.casos({ q, marcado, autorizado, tcle }).pipe(catchError(() => of(null)), startWith(undefined))),
  ), { initialValue: undefined as { total: number; itens: CasoRelato[] } | null | undefined });

  protected abrir(c: CasoRelato): void { if (c.tcleArquivoId) this.arquivos.abrir(c.tcleArquivoId, 'tcle'); }
  protected baixar(formato: 'csv' | 'json' | 'dicionario'): void {
    this.baixando.set(true);
    this.req.exportar(formato).subscribe({
      next: blob => {
        this.baixando.set(false);
        const a = document.createElement('a');
        a.href = URL.createObjectURL(blob);
        a.download = formato === 'dicionario' ? 'dicionario-de-dados.csv' : `base-anonimizada.${formato}`;
        a.click();
        URL.revokeObjectURL(a.href);
      },
      error: e => { this.baixando.set(false); this.snack.open(mensagemDeErro(e), 'Fechar', { duration: 6000 }); },
    });
  }
}
