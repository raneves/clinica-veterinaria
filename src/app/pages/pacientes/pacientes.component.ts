// Lista de pacientes (animais). Modo `gestao`: CRUD completo. Modo `ficha`: só escolher o paciente e abrir o prontuário.
// Modo `atendimento`: escolher o paciente para abrir um atendimento (a ficha tem o botão "Novo atendimento").
// O modo vem dos dados da rota (`data: { modo }`).
import { ChangeDetectionStrategy, Component, computed, inject, input } from '@angular/core';
import { RouterLink } from '@angular/router';
import { filter, switchMap } from 'rxjs';
import { MatButtonModule } from '@angular/material/button';
import { MatCardModule } from '@angular/material/card';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatIconModule } from '@angular/material/icon';
import { MatInputModule } from '@angular/material/input';
import { MatPaginatorModule } from '@angular/material/paginator';
import { MatProgressBarModule } from '@angular/material/progress-bar';
import { MatSnackBar, MatSnackBarModule } from '@angular/material/snack-bar';
import { MatTableModule } from '@angular/material/table';
import { MatTooltipModule } from '@angular/material/tooltip';
import { AnimalService } from '../../core/api/animal.service';
import { AnimalComResponsavel } from '../../core/models/clinica.models';
import { idadeCurta, iconeAnimal, nomeEspecie, sexoRotulo } from '../../core/util/animal.util';
import { TelefonePipe } from '../../shared/pipes/formato.pipes';
import { mensagemDeErro } from '../../core/util/http-error';
import { DialogosService } from '../../shared/dialogs/dialogos.service';
import { listaPaginada } from '../../shared/util/lista-paginada';
import { AvatarComponent } from '../../shared/avatar/avatar.component';
import { PageHeaderComponent } from '../../shared/page-header/page-header.component';
import { AberturaAtendimentoService } from '../atendimento/abertura-atendimento.service';

@Component({
  selector: 'app-pacientes',
  imports: [
    RouterLink, MatButtonModule, MatCardModule, MatFormFieldModule, MatIconModule, MatInputModule, MatPaginatorModule,
    MatProgressBarModule, MatSnackBarModule, MatTableModule, MatTooltipModule, PageHeaderComponent, TelefonePipe, AvatarComponent,
  ],
  templateUrl: './pacientes.component.html',
  styleUrl: './pacientes.component.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class PacientesComponent {
  private readonly service = inject(AnimalService);
  private readonly dialogos = inject(DialogosService);
  private readonly snack = inject(MatSnackBar);
  private readonly abertura = inject(AberturaAtendimentoService);

  readonly modo = input<'gestao' | 'ficha' | 'atendimento'>('gestao');
  readonly titulo = computed(() => ({ gestao: 'Pacientes', ficha: 'Ficha do animal', atendimento: 'Abrir atendimento' })[this.modo()]);
  readonly subtitulo = computed(() => ({ gestao: 'Cadastro dos animais atendidos pela clínica.', ficha: 'Escolha o paciente para abrir o prontuário.', atendimento: 'Escolha o paciente que será atendido. Se ele ainda não tem cadastro, cadastre o responsável e o paciente primeiro.' })[this.modo()]);
  readonly gestao = computed(() => this.modo() === 'gestao');
  readonly colunas = computed(() => (this.gestao() ? ['nome', 'especie', 'responsavel', 'idade', 'acoes'] : ['nome', 'especie', 'responsavel', 'acoes']));

  readonly lista = listaPaginada(c => this.service.listarComResponsavel(c));

  idade = idadeCurta;
  icone = iconeAnimal;
  especie = nomeEspecie;
  sexo = sexoRotulo;

  /** RF-04: abre o atendimento direto da lista (diálogo de abertura) e vai para a tela dele. */
  abrirAtendimento(a: AnimalComResponsavel): void { this.abertura.abrir(a, a.responsavel); }

  excluir(a: AnimalComResponsavel): void {
    this.dialogos.confirmar({
      titulo: 'Excluir paciente', mensagem: `Excluir ${a.nome} (prontuário ${a.prontuario})? Esta ação não pode ser desfeita.`,
      confirmar: 'Excluir', perigo: true,
    }).pipe(filter(Boolean), switchMap(() => this.service.remover(a.id))).subscribe({
      next: () => { this.snack.open('Paciente excluído.', 'Fechar', { duration: 3000 }); this.lista.aposExcluir(); },
      error: e => this.snack.open(mensagemDeErro(e), 'Fechar', { duration: 7000 }),
    });
  }
}
