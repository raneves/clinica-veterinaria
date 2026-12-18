// RF-41: clínicas que usam o sistema (nome, IES, endereço, cidade e RT), usadas no número do atendimento e no cabeçalho
// do prontuário e das receitas. Cada atendimento pertence a uma clínica; o usuário pode atuar em mais de uma (perfil por clínica).
// A logomarca (opcional) sai no cabeçalho dos receituários.
import { ChangeDetectionStrategy, Component, inject } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { BehaviorSubject, catchError, filter, forkJoin, map, of, switchMap } from 'rxjs';
import { HttpClient } from '@angular/common/http';
import { RouterLink } from '@angular/router';
import { MatButtonModule } from '@angular/material/button';
import { MatCardModule } from '@angular/material/card';
import { MatIconModule } from '@angular/material/icon';
import { MatSnackBar } from '@angular/material/snack-bar';
import { MatTableModule } from '@angular/material/table';
import { MatTooltipModule } from '@angular/material/tooltip';
import { environment } from '../../../environments/environment';
import { CatalogoService } from '../../core/api/catalogo.service';
import { ClinicaCadastro } from '../../core/models/atendimento.models';
import { ResponsavelTecnico, UsuarioResumo } from '../../core/models/clinica.models';
import { mensagemDeErro } from '../../core/util/http-error';
import { DialogosService } from '../../shared/dialogs/dialogos.service';
import { TelefonePipe } from '../../shared/pipes/formato.pipes';
import { PageHeaderComponent } from '../../shared/page-header/page-header.component';
import { StatusBadgeComponent } from '../../shared/status-badge/status-badge.component';
import { AvatarComponent } from '../../shared/avatar/avatar.component';

const UFS = ['AC', 'AL', 'AP', 'AM', 'BA', 'CE', 'DF', 'ES', 'GO', 'MA', 'MT', 'MS', 'MG', 'PA', 'PB', 'PR', 'PE', 'PI', 'RJ', 'RN', 'RS', 'RO', 'RR', 'SC', 'SP', 'SE', 'TO'];

interface Linha extends ClinicaCadastro { rt: string; }

@Component({
  selector: 'app-clinicas',
  imports: [RouterLink, MatButtonModule, MatCardModule, MatIconModule, MatTableModule, MatTooltipModule, PageHeaderComponent, StatusBadgeComponent, TelefonePipe, AvatarComponent],
  templateUrl: './clinicas.component.html',
  styleUrl: './clinicas.component.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ClinicasComponent {
  private readonly catalogo = inject(CatalogoService);
  private readonly http = inject(HttpClient);
  private readonly dialogos = inject(DialogosService);
  private readonly snack = inject(MatSnackBar);
  protected readonly colunas = ['nome', 'endereco', 'rt', 'situacao', 'acoes'];
  private readonly recarga = new BehaviorSubject<void>(undefined);

  protected readonly linhas = toSignal(this.recarga.pipe(switchMap(() => forkJoin({
    clinicas: this.catalogo.clinicas(),
    rts: this.http.get<ResponsavelTecnico[]>(`${environment.apiUrl}/responsaveisTecnicos`),
    usuarios: this.http.get<UsuarioResumo[]>(`${environment.apiUrl}/usuarios`),
  }).pipe(
    map(({ clinicas, rts, usuarios }) => clinicas.map((c): Linha => {
      const rt = rts.find(r => r.clinicaId === c.id && !r.vigenciaFim);
      const u = rt && usuarios.find(x => x.id === rt.usuarioId);
      return { ...c, rt: u ? `${u.nome}${u.crmv ? ` · CRMV-${u.crmv.uf} ${u.crmv.numero}` : ''}` : 'Não definido' };
    })),
    map(l => l as Linha[] | null), catchError(() => of(null)),
  ))), { initialValue: [] as Linha[] | null });

  protected editar(c?: ClinicaCadastro): void {
    this.dialogos.formulario({
      titulo: c ? 'Alterar clínica' : 'Nova clínica',
      subtitulo: 'O responsável técnico é definido na tela Responsável técnico (com a ART).',
      campos: [
        { nome: 'nome', rotulo: 'Nome da clínica', tipo: 'texto', obrigatorio: true, inteira: true },
        { nome: 'ies', rotulo: 'Instituição de ensino (IES)', tipo: 'texto', obrigatorio: true },
        { nome: 'sigla', rotulo: 'Sigla (número do atendimento)', tipo: 'texto', obrigatorio: true, dica: '2 a 5 letras, ex.: LDA' },
        { nome: 'logradouro', rotulo: 'Endereço', tipo: 'texto', inteira: true },
        { nome: 'cidade', rotulo: 'Cidade', tipo: 'texto', obrigatorio: true },
        { nome: 'uf', rotulo: 'UF', tipo: 'select', obrigatorio: true, opcoes: UFS },
        { nome: 'telefone', rotulo: 'Telefone', tipo: 'texto' },
        { nome: 'cnpj', rotulo: 'CNPJ', tipo: 'texto' },
        { nome: 'logoId', rotulo: 'Logomarca', tipo: 'imagem', imagem: 'logo', dica: 'Opcional. Sai no cabeçalho dos receituários. PNG com fundo transparente fica melhor.' },
      ],
      valor: c ? { ...c, logoId: c.logoId ?? null } : { uf: 'PR', logoId: null }, confirmar: c ? 'Salvar alterações' : 'Incluir',
      salvar: v => this.catalogo.salvarClinica({ ...c, ...v, ativo: c?.ativo ?? true } as Partial<ClinicaCadastro>, !!c),
    }).pipe(filter(Boolean)).subscribe(() => { this.snack.open('Clínica salva.', 'Fechar', { duration: 2500 }); this.recarga.next(); });
  }

  protected alternar(c: ClinicaCadastro): void {
    this.catalogo.alternarAtivo('clinicas', c.id, !c.ativo).subscribe({
      next: () => { this.snack.open(c.ativo ? 'Clínica desativada. O histórico continua.' : 'Clínica reativada.', 'Fechar', { duration: 3000 }); this.recarga.next(); },
      error: e => this.snack.open(mensagemDeErro(e), 'Fechar', { duration: 6000 }),
    });
  }
}
