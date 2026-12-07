// Gestão docente (coordenação): revisões pendentes, validadas no mês e tempo médio até validar, por professor.
import { ChangeDetectionStrategy, Component, inject } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { catchError, of } from 'rxjs';
import { MatCardModule } from '@angular/material/card';
import { MatIconModule } from '@angular/material/icon';
import { MatProgressBarModule } from '@angular/material/progress-bar';
import { MatTableModule } from '@angular/material/table';
import { InicioService } from '../../core/api/inicio.service';
import { RevisaoProfessor } from '../../core/models/inicio.models';
import { PageHeaderComponent } from '../../shared/page-header.component';

@Component({
  selector: 'app-gestao-docente',
  imports: [MatCardModule, MatIconModule, MatProgressBarModule, MatTableModule, PageHeaderComponent],
  template: `
    <div class="pv-page">
      <app-page-header titulo="Gestão docente" subtitulo="Acompanhe a carga de revisões de cada professor."
                       [trilha]="[{ rotulo: 'Início', rota: '/inicio' }, { rotulo: 'Gestão docente' }]" />
      <mat-card>
        @if (dados() === undefined) { <mat-progress-bar mode="indeterminate" /> }
        @if (dados() === null) {
          <div class="pv-state erro" role="alert"><mat-icon>error</mat-icon><p>Não foi possível carregar os dados. Verifique se a API está rodando.</p></div>
        } @else if (dados(); as lista) {
          <div class="pv-table-wrap">
            <table mat-table [dataSource]="lista">
              <ng-container matColumnDef="professor"><th mat-header-cell *matHeaderCellDef>Professor</th><td mat-cell *matCellDef="let p"><b>{{ p.professor }}</b></td></ng-container>
              <ng-container matColumnDef="pendentes"><th mat-header-cell *matHeaderCellDef>Pendentes</th><td mat-cell *matCellDef="let p" class="num">{{ p.pendentes }}</td></ng-container>
              <ng-container matColumnDef="validadosMes"><th mat-header-cell *matHeaderCellDef>Validados no mês</th><td mat-cell *matCellDef="let p" class="num">{{ p.validadosMes }}</td></ng-container>
              <ng-container matColumnDef="tempoMedio"><th mat-header-cell *matHeaderCellDef>Tempo médio até validar</th><td mat-cell *matCellDef="let p" class="num">{{ p.tempoMedio }}</td></ng-container>
              <tr mat-header-row *matHeaderRowDef="colunas"></tr>
              <tr mat-row *matRowDef="let row; columns: colunas"></tr>
            </table>
          </div>
        }
      </mat-card>
    </div>
  `,
  styles: [':host { display: block; }'],
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class GestaoDocenteComponent {
  protected readonly dados = toSignal(inject(InicioService).revisoesProfessor().pipe(catchError(() => of(null))));
  protected readonly colunas = ['professor', 'pendentes', 'validadosMes', 'tempoMedio'];
}
