// Retornos agendados: os atrasados primeiro. A recepção usa para ligar para os responsáveis.
import { ChangeDetectionStrategy, Component, inject } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { RouterLink } from '@angular/router';
import { catchError, of } from 'rxjs';
import { MatButtonModule } from '@angular/material/button';
import { MatCardModule } from '@angular/material/card';
import { MatIconModule } from '@angular/material/icon';
import { MatProgressBarModule } from '@angular/material/progress-bar';
import { MatTableModule } from '@angular/material/table';
import { InicioService } from '../../core/api/inicio.service';
import { Retorno } from '../../core/models/inicio.models';
import { TelefonePipe } from '../../shared/formato.pipes';
import { PageHeaderComponent } from '../../shared/page-header.component';
import { StatusBadgeComponent } from '../../shared/status-badge.component';

@Component({
  selector: 'app-retornos',
  imports: [RouterLink, MatButtonModule, MatCardModule, MatIconModule, MatProgressBarModule, MatTableModule, PageHeaderComponent, StatusBadgeComponent, TelefonePipe],
  template: `
    <div class="pv-page">
      <app-page-header titulo="Retornos" subtitulo="Pacientes com retorno marcado. Copie o telefone para ligar ou enviar mensagem ao responsável."
                       [trilha]="[{ rotulo: 'Início', rota: '/inicio' }, { rotulo: 'Retornos' }]" />
      <mat-card>
        @if (dados() === undefined) { <mat-progress-bar mode="indeterminate" /> }
        @if (dados() === null) {
          <div class="pv-state erro" role="alert"><mat-icon>error</mat-icon><p>Não foi possível carregar os retornos. Verifique se a API está rodando.</p></div>
        } @else if (dados(); as lista) {
          @if (!lista.length) { <div class="pv-state"><mat-icon>event_available</mat-icon><p>Nenhum retorno pendente.</p></div> }
          @else {
            <div class="pv-table-wrap">
              <table mat-table [dataSource]="lista">
                <ng-container matColumnDef="animal"><th mat-header-cell *matHeaderCellDef>Paciente</th><td mat-cell *matCellDef="let r"><b>{{ r.animal }}</b></td></ng-container>
                <ng-container matColumnDef="responsavel"><th mat-header-cell *matHeaderCellDef>Responsável</th><td mat-cell *matCellDef="let r">{{ r.responsavel }}<span class="cell-sub num">{{ r.telefone | telefone }}</span></td></ng-container>
                <ng-container matColumnDef="quando"><th mat-header-cell *matHeaderCellDef>Retorno</th><td mat-cell *matCellDef="let r">{{ r.quando }}</td></ng-container>
                <ng-container matColumnDef="situacao"><th mat-header-cell *matHeaderCellDef>Situação</th><td mat-cell *matCellDef="let r"><app-status-badge [texto]="r.atrasado ? 'Atrasado' : 'Hoje'" /></td></ng-container>
                <ng-container matColumnDef="acoes"><th mat-header-cell *matHeaderCellDef><span class="sr-only">Ações</span></th>
                  <td mat-cell *matCellDef="let r"><a mat-stroked-button [routerLink]="['/ficha-animal', r.animalId]"><mat-icon>assignment</mat-icon>Abrir ficha</a></td></ng-container>
                <tr mat-header-row *matHeaderRowDef="colunas"></tr>
                <tr mat-row *matRowDef="let row; columns: colunas"></tr>
              </table>
            </div>
          }
        }
      </mat-card>
    </div>
  `,
  styles: [':host { display: block; }'],
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class RetornosComponent {
  /** `undefined` = carregando, `null` = erro. */
  protected readonly dados = toSignal(inject(InicioService).retornos().pipe(catchError(() => of(null))));
  protected readonly colunas = ['animal', 'responsavel', 'quando', 'situacao', 'acoes'];
}
