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
import { AuthService } from '../../core/auth.service';
import { CasoRelato } from '../../core/models/requisitos.models';
import { mensagemDeErro } from '../../core/util/http-error';
import { PageHeaderComponent } from '../../shared/page-header.component';
import { StatusBadgeComponent } from '../../shared/status-badge.component';

@Component({
  selector: 'app-pesquisa',
  imports: [DatePipe, FormsModule, RouterLink, MatButtonModule, MatButtonToggleModule, MatCardModule, MatFormFieldModule, MatIconModule, MatInputModule, MatProgressBarModule, PageHeaderComponent, StatusBadgeComponent],
  template: `
    <div class="pv-page">
      <app-page-header titulo="Pesquisa e relatos de caso" subtitulo="Casos marcados como potencial relato, autorização de uso em pesquisa e ensino, TCLE e exportação anonimizada."
                       [trilha]="[{ rotulo: 'Início', rota: '/inicio' }, { rotulo: 'Pesquisa e relatos' }]" />

      @if (podeExportar()) {
        <mat-card class="export">
          <h2>Exportar base anonimizada</h2>
          <p class="muted">Só entram atendimentos validados de pacientes com TCLE e autorização de pesquisa. Nome, telefone, endereço e CPF do responsável são removidos; o município fica. Cada exportação é registrada na auditoria.</p>
          <div class="botoes">
            <button mat-flat-button (click)="baixar('csv')" [disabled]="baixando()"><mat-icon>download</mat-icon>CSV</button>
            <button mat-stroked-button (click)="baixar('json')" [disabled]="baixando()"><mat-icon>data_object</mat-icon>JSON</button>
            <button mat-button (click)="baixar('dicionario')" [disabled]="baixando()"><mat-icon>menu_book</mat-icon>Dicionário de dados</button>
          </div>
        </mat-card>
      }

      <mat-card>
        <div class="filtros">
          <mat-form-field subscriptSizing="dynamic" class="busca"><mat-label>Buscar por número, paciente ou diagnóstico</mat-label><input matInput [ngModel]="q()" (ngModelChange)="q.set($event)"></mat-form-field>
          <span class="grupo"><span class="rot">Relato</span>
            <mat-button-toggle-group [value]="marcado()" (change)="marcado.set($event.value)" aria-label="Marcados para relato" hideSingleSelectionIndicator>
              <mat-button-toggle value="">Todos</mat-button-toggle><mat-button-toggle value="true">Marcados</mat-button-toggle></mat-button-toggle-group></span>
          <span class="grupo"><span class="rot">Autorização</span>
            <mat-button-toggle-group [value]="autorizado()" (change)="autorizado.set($event.value)" aria-label="Autorizados" hideSingleSelectionIndicator>
              <mat-button-toggle value="">Todos</mat-button-toggle><mat-button-toggle value="true">Autorizados</mat-button-toggle></mat-button-toggle-group></span>
          <span class="grupo"><span class="rot">TCLE</span>
            <mat-button-toggle-group [value]="tcle()" (change)="tcle.set($event.value)" aria-label="TCLE" hideSingleSelectionIndicator>
              <mat-button-toggle value="">Todos</mat-button-toggle><mat-button-toggle value="true">Com TCLE</mat-button-toggle><mat-button-toggle value="false">Sem TCLE</mat-button-toggle></mat-button-toggle-group></span>
        </div>
        @if (dados() === undefined) { <mat-progress-bar mode="indeterminate" /> }
        @if (dados() === null) {
          <div class="pv-state erro" role="alert"><mat-icon>error</mat-icon><p>Não foi possível carregar os casos.</p></div>
        } @else if (dados(); as d) {
          <p class="muted">{{ d.total }} caso(s){{ d.total > d.itens.length ? ', mostrando ' + d.itens.length : '' }}.</p>
          <div class="pv-table-wrap">
            <table class="tabela">
              <thead><tr><th>Atendimento</th><th>Paciente</th><th>Diagnóstico</th><th>Relato</th><th>Autorização</th><th>TCLE</th></tr></thead>
              <tbody>
                @for (c of d.itens; track c.id) {
                  <tr>
                    <td><a [routerLink]="['/atendimentos', c.numero]" class="num">{{ c.numero }}</a><span class="cell-sub">{{ c.data | date: 'dd/MM/yyyy' }} · {{ c.status }}</span></td>
                    <td><a [routerLink]="['/ficha-animal', c.animalId]">{{ c.animal }}</a><span class="cell-sub">{{ c.especie }}</span></td>
                    <td>{{ c.diagnostico || '—' }}</td>
                    <td>@if (c.marcado) { <app-status-badge texto="Potencial relato" tom="brand" /><span class="cell-sub">{{ c.justificativa }}</span> } @else { <span class="cell-sub">—</span> }</td>
                    <td>@if (c.pesquisa) { <app-status-badge texto="Pesquisa" tom="success" /> } @if (c.ensino) { <app-status-badge texto="Ensino" tom="success" /> } @if (!c.pesquisa && !c.ensino) { <span class="cell-sub">Não autorizado</span> }</td>
                    <td>@if (c.tcle) { <button mat-button (click)="abrir(c)"><mat-icon>task_alt</mat-icon>{{ c.tcleData | date: 'dd/MM/yy' }} · v{{ c.tcleVersao }}</button> } @else { <app-status-badge texto="Sem TCLE" tom="warning" /> }</td>
                  </tr>
                } @empty { <tr><td colspan="6" class="vazio">Nenhum caso para estes filtros.</td></tr> }
              </tbody>
            </table>
          </div>
        }
      </mat-card>
    </div>
  `,
  styles: [`
    .export { padding: 16px 20px; h2 { margin: 0 0 4px; font-size: 16px; } .botoes { display: flex; flex-wrap: wrap; gap: 8px; margin-top: 8px; } }
    .filtros { display: flex; flex-wrap: wrap; gap: 12px 20px; align-items: flex-end; padding: 4px 4px 12px; .busca { width: 320px; } .grupo { display: flex; flex-direction: column; gap: 2px; .rot { font-size: 12px; color: var(--pv-text-muted); } } }
    .tabela { width: 100%; border-collapse: collapse; font-size: 13.5px; th, td { text-align: left; padding: 8px 10px; border-bottom: 1px solid var(--pv-border); vertical-align: top; } th { color: var(--pv-text-muted); font-weight: 500; } .vazio { text-align: center; color: var(--pv-text-muted); padding: 24px; } }
    .muted { color: var(--pv-text-muted); margin: 4px 0 8px; }
  `],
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
