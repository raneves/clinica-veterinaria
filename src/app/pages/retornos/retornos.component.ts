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
import { TelefonePipe } from '../../shared/formato.pipes';
import { PageHeaderComponent } from '../../shared/page-header.component';
import { StatusBadgeComponent, TomBadge } from '../../shared/status-badge.component';

const iso = (d: Date) => new Date(d.getTime() - d.getTimezoneOffset() * 60_000).toISOString().slice(0, 10);
const somarDias = (n: number) => { const d = new Date(); d.setDate(d.getDate() + n); return iso(d); };
const TONS: Record<string, TomBadge> = { 'Não realizado': 'danger', 'Hoje': 'brand', 'Previsto': 'info', 'Realizado': 'success' };

@Component({
  selector: 'app-retornos',
  imports: [
    DatePipe, FormsModule, RouterLink, MatButtonModule, MatButtonToggleModule, MatCardModule, MatFormFieldModule, MatIconModule, MatInputModule,
    MatProgressBarModule, MatTableModule, MatTooltipModule, PageHeaderComponent, StatusBadgeComponent, TelefonePipe,
  ],
  template: `
    <div class="pv-page">
      <app-page-header titulo="Retornos" subtitulo="Retornos previstos nas consultas e os que não foram realizados. Ligue para o responsável para remarcar."
                       [trilha]="[{ rotulo: 'Início', rota: '/inicio' }, { rotulo: 'Retornos' }]" />
      <mat-card>
        <div class="filtros">
          <mat-form-field subscriptSizing="dynamic"><mat-label>De</mat-label><input matInput type="date" [ngModel]="de()" (ngModelChange)="de.set($event)"></mat-form-field>
          <mat-form-field subscriptSizing="dynamic"><mat-label>Até</mat-label><input matInput type="date" [ngModel]="ate()" (ngModelChange)="ate.set($event)"></mat-form-field>
          <span class="atalhos">
            <button mat-button (click)="periodo(-30, 0)">Últimos 30 dias</button>
            <button mat-button (click)="periodo(0, 7)">Próximos 7 dias</button>
            <button mat-button (click)="de.set(''); ate.set('')">Todo o período</button>
          </span>
          <mat-button-toggle-group [value]="situacao()" (change)="situacao.set($event.value)" aria-label="Situação" hideSingleSelectionIndicator>
            <mat-button-toggle value="">Todos</mat-button-toggle>
            <mat-button-toggle value="Não realizado">Não realizados</mat-button-toggle>
            <mat-button-toggle value="Hoje">Hoje</mat-button-toggle>
            <mat-button-toggle value="Previsto">Previstos</mat-button-toggle>
            <mat-button-toggle value="Realizado">Realizados</mat-button-toggle>
          </mat-button-toggle-group>
        </div>
        @if (dados() === undefined) { <mat-progress-bar mode="indeterminate" /> }
        @if (dados() === null) {
          <div class="pv-state erro" role="alert"><mat-icon>error</mat-icon><p>Não foi possível carregar os retornos. Verifique se a API está rodando.</p></div>
        } @else if (dados(); as lista) {
          <p class="resumo">{{ lista.length }} {{ lista.length === 1 ? 'retorno' : 'retornos' }} no período · <b>{{ naoRealizados() }}</b> não realizado(s)</p>
          @if (!lista.length) { <div class="pv-state"><mat-icon>event_available</mat-icon><p>Nenhum retorno no período.</p></div> }
          @else {
            <div class="pv-table-wrap">
              <table mat-table [dataSource]="lista">
                <ng-container matColumnDef="data"><th mat-header-cell *matHeaderCellDef>Retorno previsto</th>
                  <td mat-cell *matCellDef="let r" class="num">{{ r.retornoPrevisto | date: 'dd/MM/yyyy' }}@if (r.diasAtraso) { <span class="cell-sub atraso">há {{ r.diasAtraso }} {{ r.diasAtraso === 1 ? 'dia' : 'dias' }}</span> }</td></ng-container>
                <ng-container matColumnDef="animal"><th mat-header-cell *matHeaderCellDef>Paciente</th>
                  <td mat-cell *matCellDef="let r"><b>{{ r.animal }}</b><span class="cell-sub">{{ r.especie }} · {{ r.diagnostico }}</span></td></ng-container>
                <ng-container matColumnDef="responsavel"><th mat-header-cell *matHeaderCellDef>Responsável e telefone</th>
                  <td mat-cell *matCellDef="let r">{{ r.responsavel }}
                    <span class="tel num">{{ r.telefone | telefone }}
                      <button mat-icon-button (click)="copiar(r.telefone)" matTooltip="Copiar telefone" [attr.aria-label]="'Copiar telefone de ' + r.responsavel"><mat-icon>content_copy</mat-icon></button></span>
                    @if (r.telefone2) { <span class="cell-sub num">{{ r.telefone2 | telefone }}</span> }</td></ng-container>
                <ng-container matColumnDef="origem"><th mat-header-cell *matHeaderCellDef>Consulta</th>
                  <td mat-cell *matCellDef="let r"><a [routerLink]="['/atendimentos', r.numero]" class="num">{{ r.numero }}</a><span class="cell-sub">{{ r.dataAtendimento | date: 'dd/MM/yyyy' }}</span></td></ng-container>
                <ng-container matColumnDef="situacao"><th mat-header-cell *matHeaderCellDef>Situação</th>
                  <td mat-cell *matCellDef="let r"><app-status-badge [texto]="r.situacao" [tom]="tom(r.situacao)" />
                    @if (r.retornoNumero) { <a class="cell-sub" [routerLink]="['/atendimentos', r.retornoNumero]">{{ r.retornoNumero }}</a> }</td></ng-container>
                <ng-container matColumnDef="acoes"><th mat-header-cell *matHeaderCellDef><span class="sr-only">Ações</span></th>
                  <td mat-cell *matCellDef="let r"><a mat-stroked-button [routerLink]="['/ficha-animal', r.animalId]"><mat-icon>assignment</mat-icon>Ficha</a></td></ng-container>
                <tr mat-header-row *matHeaderRowDef="colunas"></tr>
                <tr mat-row *matRowDef="let row; columns: colunas" [class.atrasado]="row.situacao === 'Não realizado'"></tr>
              </table>
            </div>
          }
        }
      </mat-card>
    </div>
  `,
  styles: [`
    :host { display: block; }
    .filtros { display: flex; flex-wrap: wrap; gap: 12px; align-items: center; padding: 16px 20px 8px; mat-form-field { width: 170px; } }
    .atalhos { display: inline-flex; flex-wrap: wrap; }
    .resumo { margin: 0; padding: 4px 20px 12px; font-size: 13.5px; color: var(--pv-text-muted); }
    .tel { display: flex; align-items: center; gap: 2px; font-weight: 600; button { transform: scale(.85); } }
    .atraso { color: var(--pv-danger-fg); }
    tr.atrasado td { background: #fff8f7; }
  `],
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
    navigator.clipboard?.writeText(mascara.telefone(tel)).then(() => this.snack.open('Telefone copiado.', 'Fechar', { duration: 2000 }));
  }
}
