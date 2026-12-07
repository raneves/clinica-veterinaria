// Portfólio do aluno no semestre: atendimentos por categoria.
import { ChangeDetectionStrategy, Component, inject } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { RouterLink } from '@angular/router';
import { catchError, of } from 'rxjs';
import { MatButtonModule } from '@angular/material/button';
import { MatCardModule } from '@angular/material/card';
import { MatIconModule } from '@angular/material/icon';
import { MatProgressBarModule } from '@angular/material/progress-bar';
import { InicioService } from '../../core/api/inicio.service';
import { Barra } from '../../core/models/inicio.models';
import { PageHeaderComponent } from '../../shared/page-header.component';

@Component({
  selector: 'app-portfolio',
  imports: [RouterLink, MatButtonModule, MatCardModule, MatIconModule, MatProgressBarModule, PageHeaderComponent],
  template: `
    <div class="pv-page">
      <app-page-header titulo="Meu portfólio" subtitulo="Seus atendimentos no semestre, por categoria."
                       [trilha]="[{ rotulo: 'Início', rota: '/inicio' }, { rotulo: 'Meu portfólio' }]">
        <a mat-stroked-button routerLink="/meus-atendimentos"><mat-icon>assignment</mat-icon>Ver meus atendimentos</a>
      </app-page-header>
      <mat-card>
        @if (dados() === undefined) { <mat-progress-bar mode="indeterminate" /> }
        @if (dados() === null) {
          <div class="pv-state erro" role="alert"><mat-icon>error</mat-icon><p>Não foi possível carregar o portfólio. Verifique se a API está rodando.</p></div>
        } @else if (dados(); as lista) {
          <mat-card-content class="bars">
            @for (b of lista; track b.id) {
              <div class="bar-row"><span>{{ b.rotulo }}</span><div class="trilho" role="img" [attr.aria-label]="b.rotulo + ': ' + b.valor"><div class="barra" [style.width.%]="percentual(b, lista)"></div></div><span class="num">{{ b.valor }}</span></div>
            } @empty { <p class="muted">Nenhum atendimento registrado no semestre.</p> }
          </mat-card-content>
        }
      </mat-card>
    </div>
  `,
  styles: [`
    :host { display: block; }
    .bars { display: flex; flex-direction: column; gap: 14px; padding: 20px; }
    .bar-row { display: grid; grid-template-columns: 180px 1fr 40px; align-items: center; gap: 12px; }
    .trilho { height: 10px; border-radius: 999px; background: var(--pv-surface-alt); overflow: hidden; }
    .barra { height: 100%; border-radius: 999px; background: var(--pv-primary-600, var(--pv-primary-700)); }
    .num { text-align: right; font-variant-numeric: tabular-nums; }
    .muted { color: var(--pv-text-muted); }
  `],
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class PortfolioComponent {
  protected readonly dados = toSignal(inject(InicioService).portfolio().pipe(catchError(() => of(null))));
  protected percentual(b: Barra, lista: Barra[]): number { return (b.valor / Math.max(1, ...lista.map(x => x.valor))) * 100; }
}
