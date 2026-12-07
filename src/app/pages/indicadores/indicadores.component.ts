// Painel de indicadores (coordenação e pesquisador): números do perfil e atendimentos do mês por espécie.
// Só dados agregados, sem identificação de responsáveis.
import { ChangeDetectionStrategy, Component, computed, inject } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { RouterLink } from '@angular/router';
import { catchError, forkJoin, of } from 'rxjs';
import { MatButtonModule } from '@angular/material/button';
import { MatCardModule } from '@angular/material/card';
import { MatIconModule } from '@angular/material/icon';
import { MatProgressBarModule } from '@angular/material/progress-bar';
import { InicioService } from '../../core/api/inicio.service';
import { AuthService } from '../../core/auth.service';
import { Barra, Indicador } from '../../core/models/inicio.models';
import { PageHeaderComponent } from '../../shared/page-header.component';

@Component({
  selector: 'app-indicadores',
  imports: [RouterLink, MatButtonModule, MatCardModule, MatIconModule, MatProgressBarModule, PageHeaderComponent],
  template: `
    <div class="pv-page">
      <app-page-header titulo="Indicadores" subtitulo="Dados agregados da clínica. Nomes, telefones e endereços de responsáveis não aparecem aqui."
                       [trilha]="[{ rotulo: 'Início', rota: '/inicio' }, { rotulo: 'Indicadores' }]">
        @if (perfil() === 'coord') { <a mat-stroked-button routerLink="/gestao-docente"><mat-icon>school</mat-icon>Gestão docente</a> }
      </app-page-header>

      @if (dados() === undefined) { <mat-progress-bar mode="indeterminate" /> }
      @if (dados() === null) {
        <mat-card><div class="pv-state erro" role="alert"><mat-icon>error</mat-icon><p>Não foi possível carregar os indicadores. Verifique se a API está rodando.</p></div></mat-card>
      } @else if (dados(); as d) {
        <div class="stats">
          @for (i of d.indicadores; track i.id) {
            <mat-card class="stat" [class.alert]="i.alerta">
              <span class="ic"><mat-icon>{{ i.icone }}</mat-icon></span>
              <div><b>{{ i.valor }}</b><span>{{ i.rotulo }}</span></div>
            </mat-card>
          }
        </div>
        <mat-card>
          <mat-card-header><mat-card-title>Atendimentos do mês por espécie</mat-card-title></mat-card-header>
          <mat-card-content class="bars">
            @for (b of d.especies; track b.id) {
              <div class="bar-row"><span>{{ b.rotulo }}</span><div class="trilho" role="img" [attr.aria-label]="b.rotulo + ': ' + b.valor"><div class="barra" [style.width.%]="percentual(b)"></div></div><span class="num">{{ b.valor }}</span></div>
            } @empty { <p class="muted">Sem atendimentos no mês.</p> }
          </mat-card-content>
        </mat-card>
      }
    </div>
  `,
  styles: [`
    :host { display: block; }
    .stats { display: grid; grid-template-columns: repeat(auto-fit, minmax(220px, 1fr)); gap: 16px; }
    .stat { flex-direction: row; align-items: center; gap: 14px; padding: 16px 18px; }
    .stat .ic { width: 42px; height: 42px; border-radius: 12px; display: inline-flex; align-items: center; justify-content: center; background: var(--pv-primary-50); color: var(--pv-primary-700); }
    .stat div { display: flex; flex-direction: column; }
    .stat b { font-size: 24px; line-height: 1.1; }
    .stat span:not(.ic) { color: var(--pv-text-muted); font-size: 13px; }
    .stat.alert .ic { background: var(--pv-danger-bg, #fdecea); color: var(--pv-danger); }
    .bars { display: flex; flex-direction: column; gap: 12px; padding-top: 12px; }
    .bar-row { display: grid; grid-template-columns: 140px 1fr 40px; align-items: center; gap: 12px; }
    .trilho { height: 10px; border-radius: 999px; background: var(--pv-surface-alt); overflow: hidden; }
    .barra { height: 100%; border-radius: 999px; background: var(--pv-primary-600, var(--pv-primary-700)); }
    .num { text-align: right; font-variant-numeric: tabular-nums; }
    .muted { color: var(--pv-text-muted); }
  `],
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class IndicadoresComponent {
  private readonly service = inject(InicioService);
  private readonly auth = inject(AuthService);

  /** Coordenação e pesquisador têm painel próprio; os demais perfis veem o da coordenação. */
  protected readonly perfil = computed(() => (this.auth.perfil() === 'pesquisador' ? 'pesquisador' : 'coord'));

  protected readonly dados = toSignal(
    forkJoin({ indicadores: this.service.indicadores(this.perfil()), especies: this.service.especiesDoMes() }).pipe(catchError(() => of(null)))
  );

  protected percentual(b: Barra): number {
    const maior = Math.max(1, ...(this.dados()?.especies ?? []).map(x => x.valor));
    return (b.valor / maior) * 100;
  }
}
