// RF-28: retornos previstos (data registrada na consulta) e os não realizados, com filtro por período e o telefone
// do responsável à vista, para a recepção ligar e reduzir a perda de seguimento.
import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { DatePipe } from '@angular/common';
import { toObservable, toSignal } from '@angular/core/rxjs-interop';
import { FormsModule } from '@angular/forms';
import { RouterLink } from '@angular/router';
import { catchError, debounceTime, map, of, startWith, switchMap } from 'rxjs';
import { MatButtonModule } from '@angular/material/button';
import { MatButtonToggleModule } from '@angular/material/button-toggle';
import { MatCardModule } from '@angular/material/card';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatIconModule } from '@angular/material/icon';
import { MatInputModule } from '@angular/material/input';
import { MatProgressBarModule } from '@angular/material/progress-bar';
import { MatSnackBar } from '@angular/material/snack-bar';
import { MatTableModule } from '@angular/material/table';
import { MatTooltipModule } from '@angular/material/tooltip';
import { AtendimentoClinicoService } from '../../core/api/atendimento-clinico.service';
import { RetornoPrevisto } from '../../core/models/atendimento.models';
import { mascara } from '../../core/util/mascaras';
import { TelefonePipe } from '../../shared/pipes/formato.pipes';
import { PageHeaderComponent } from '../../shared/page-header/page-header.component';
import { StatusBadgeComponent, TomBadge } from '../../shared/status-badge/status-badge.component';

const iso = (d: Date) => new Date(d.getTime() - d.getTimezoneOffset() * 60_000).toISOString().slice(0, 10);
const somarDias = (n: number) => { const d = new Date(); d.setDate(d.getDate() + n); return iso(d); };
const TONS: Record<string, TomBadge> = { 'Não realizado': 'danger', 'Hoje': 'brand', 'Previsto': 'info', 'Realizado': 'success' };

@Component({
  selector: 'app-retornos',
  imports: [
    DatePipe, FormsModule, RouterLink, MatButtonModule, MatButtonToggleModule, MatCardModule, MatFormFieldModule, MatIconModule, MatInputModule,
    MatProgressBarModule, MatTableModule, MatTooltipModule, PageHeaderComponent, StatusBadgeComponent, TelefonePipe,
  ],
  templateUrl: './retornos.component.html',
  styleUrl: './retornos.component.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class RetornosComponent {
  private readonly service = inject(AtendimentoClinicoService);
  private readonly snack = inject(MatSnackBar);

  protected readonly de = signal(somarDias(-30));
  protected readonly ate = signal(somarDias(30));
  protected readonly situacao = signal('');
  protected readonly colunas = ['data', 'animal', 'responsavel', 'origem', 'situacao', 'acoes'];
  private readonly filtro = computed(() => ({ de: this.de(), ate: this.ate(), situacao: this.situacao() }));

  /** `undefined` = carregando, `null` = erro. */
  protected readonly dados = toSignal(toObservable(this.filtro).pipe(
    debounceTime(200),
    switchMap(f => this.service.retornosPrevistos(f).pipe(map(l => l as RetornoPrevisto[] | null), catchError(() => of(null)), startWith(undefined))),
  ));
  protected readonly naoRealizados = computed(() => (this.dados() ?? []).filter(r => r.situacao === 'Não realizado').length);

  protected periodo(inicio: number, fim: number): void { this.de.set(somarDias(inicio)); this.ate.set(somarDias(fim)); }
  protected tom(s: string): TomBadge { return TONS[s] ?? 'neutral'; }
  protected copiar(tel: string): void {
    const numero = mascara.telefone(tel);
    // sem permissão ou fora de HTTPS o navegador não copia: mostra o número em vez de falhar em silêncio
    const falhou = () => this.snack.open(`Não foi possível copiar. Telefone: ${numero}`, 'Fechar', { duration: 6000 });
    if (!navigator.clipboard) { falhou(); return; }
    navigator.clipboard.writeText(numero).then(() => this.snack.open('Telefone copiado.', 'Fechar', { duration: 2000 }), falhou);
  }
}
