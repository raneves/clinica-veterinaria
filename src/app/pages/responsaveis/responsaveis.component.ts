import { ChangeDetectionStrategy, Component, inject } from '@angular/core';
import { RouterLink } from '@angular/router';
import { filter, switchMap } from 'rxjs';
import { MatButtonModule } from '@angular/material/button';
import { MatCardModule } from '@angular/material/card';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatIconModule } from '@angular/material/icon';
import { MatInputModule } from '@angular/material/input';
import { MatPaginatorModule } from '@angular/material/paginator';
import { MatProgressBarModule } from '@angular/material/progress-bar';
import { MatProgressSpinnerModule } from '@angular/material/progress-spinner';
import { MatSnackBar, MatSnackBarModule } from '@angular/material/snack-bar';
import { MatTableModule } from '@angular/material/table';
import { MatTooltipModule } from '@angular/material/tooltip';
import { ResponsavelService } from '../../core/api/responsavel.service';
import { Responsavel } from '../../core/models/clinica.models';
import { mensagemDeErro } from '../../core/util/http-error';
import { CpfPipe, TelefonePipe } from '../../shared/formato.pipes';
import { DialogosService } from '../../shared/dialogs/dialogos.service';
import { listaPaginada } from '../../shared/lista-paginada';
import { AvatarComponent } from '../../shared/avatar.component';
import { PageHeaderComponent } from '../../shared/page-header.component';

@Component({
  selector: 'app-responsaveis',
  imports: [
    RouterLink, MatButtonModule, MatCardModule, MatFormFieldModule, MatIconModule, MatInputModule, MatPaginatorModule,
    MatProgressBarModule, MatProgressSpinnerModule, MatSnackBarModule, MatTableModule, MatTooltipModule, PageHeaderComponent, CpfPipe, TelefonePipe,
    AvatarComponent,
  ],
  templateUrl: './responsaveis.component.html',
  styles: ['.com-foto { display: flex; align-items: center; gap: 12px; > span { display: flex; flex-direction: column; min-width: 0; } }'],
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ResponsaveisComponent {
  private readonly service = inject(ResponsavelService);
  private readonly dialogos = inject(DialogosService);
  private readonly snack = inject(MatSnackBar);

  readonly lista = listaPaginada(c => this.service.listar(c));
  readonly colunas = ['nome', 'telefone', 'local', 'origem', 'acoes'];

  excluir(r: Responsavel): void {
    this.dialogos.confirmar({
      titulo: 'Excluir responsável', mensagem: `Excluir o cadastro de ${r.nome}? Esta ação não pode ser desfeita.`,
      confirmar: 'Excluir', perigo: true,
    }).pipe(filter(Boolean), switchMap(() => this.service.remover(r.id))).subscribe({
      next: () => { this.snack.open('Responsável excluído.', 'Fechar', { duration: 3000 }); this.lista.aposExcluir(); },
      error: e => this.snack.open(mensagemDeErro(e), 'Fechar', { duration: 6000 }),
    });
  }
}
