// Responsável técnico e ART da clínica (RF-40 v1.1): o RT é médico-veterinário (CRMV ativo), tem ART registrada e só há um RT vigente por clínica.
import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { DatePipe } from '@angular/common';
import { catchError, forkJoin, map, of, switchMap, take } from 'rxjs';
import { MatButtonModule } from '@angular/material/button';
import { MatCardModule } from '@angular/material/card';
import { MatIconModule } from '@angular/material/icon';
import { MatProgressSpinnerModule } from '@angular/material/progress-spinner';
import { MatSnackBar, MatSnackBarModule } from '@angular/material/snack-bar';
import { MatTableModule } from '@angular/material/table';
import { ResponsavelTecnicoService } from '../../core/api/responsavel-tecnico.service';
import { AuthService } from '../../core/auth/auth.service';
import { ResponsavelTecnico, UsuarioResumo } from '../../core/models/clinica.models';
import { statusArt } from '../../core/util/art.util';
import { DialogosService } from '../../shared/dialogs/dialogos.service';
import { CampoForm } from '../../shared/dialogs/form-dialog/form-dialog.component';
import { PageHeaderComponent } from '../../shared/page-header/page-header.component';
import { StatusBadgeComponent } from '../../shared/status-badge/status-badge.component';
import { hojeIso } from '../../core/util/data';

interface LinhaRt extends ResponsavelTecnico { nome: string; crmv: string; }
interface Estado { carregando: boolean; erro: boolean; linhas: LinhaRt[]; }

const hoje = hojeIso;
const camposArt: CampoForm[] = [
  { nome: 'artNumero', rotulo: 'Número da ART', tipo: 'texto', obrigatorio: true, inteira: true },
  { nome: 'artEmissao', rotulo: 'Emissão da ART', tipo: 'data' },
  { nome: 'artValidade', rotulo: 'Validade da ART', tipo: 'data' },
  { nome: 'artArquivo', rotulo: 'Arquivo da ART (PDF)', tipo: 'texto', inteira: true, dica: 'Nome do arquivo. O envio do PDF será feito pela API definitiva' },
];

@Component({
  selector: 'app-responsavel-tecnico',
  imports: [DatePipe, MatButtonModule, MatCardModule, MatIconModule, MatProgressSpinnerModule, MatSnackBarModule, MatTableModule, PageHeaderComponent, StatusBadgeComponent],
  templateUrl: './responsavel-tecnico.component.html',
  styleUrl: './responsavel-tecnico.component.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ResponsavelTecnicoComponent {
  private readonly service = inject(ResponsavelTecnicoService);
  private readonly dialogos = inject(DialogosService);
  private readonly auth = inject(AuthService);
  private readonly snack = inject(MatSnackBar);

  readonly clinica = this.auth.clinica;
  readonly estado = signal<Estado>({ carregando: true, erro: false, linhas: [] });
  readonly vigente = computed(() => this.estado().linhas.find(l => !l.vigenciaFim) ?? null);
  readonly historico = computed(() => this.estado().linhas);
  readonly colunas = ['nome', 'art', 'validade', 'vigencia'];
  readonly statusArt = statusArt;

  constructor() { this.carregar(); }

  carregar(): void {
    const clinicaId = this.clinica()?.id ?? '';
    this.estado.update(e => ({ ...e, carregando: true, erro: false }));
    forkJoin({
      rts: this.service.listar({ filtros: { clinicaId }, ordenarPor: 'vigenciaInicio', ordem: 'desc' }),
      usuarios: this.service.usuarios(),
    }).pipe(
      map(({ rts, usuarios }) => rts.itens.map((r): LinhaRt => {
        const u = usuarios.find(x => x.id === r.usuarioId);
        return { ...r, nome: u?.nome ?? `Usuário ${r.usuarioId}`, crmv: u?.crmv ? `CRMV-${u.crmv.uf} ${u.crmv.numero}` : '—' };
      })),
      catchError(() => of(null)),
    ).subscribe(linhas => this.estado.set(linhas ? { carregando: false, erro: false, linhas } : { carregando: false, erro: true, linhas: [] }));
  }

  /** Registra um novo RT (apenas médicos-veterinários com CRMV ativo). O RT vigente é encerrado automaticamente. */
  registrar(): void {
    this.service.usuarios(true).pipe(
      take(1),
      switchMap((candidatos: UsuarioResumo[]) => this.dialogos.formulario({
        titulo: 'Registrar responsável técnico',
        subtitulo: 'Só médicos-veterinários com CRMV ativo podem ser RT. O RT atual é encerrado no dia anterior ao início da nova vigência.',
        campos: [
          { nome: 'usuarioId', rotulo: 'Médico-veterinário', tipo: 'select', obrigatorio: true, inteira: true,
            opcoes: candidatos.filter(u => u.crmv).map(u => ({ valor: u.id, rotulo: `${u.nome} · CRMV-${u.crmv!.uf} ${u.crmv!.numero}` })) },
          ...camposArt,
          { nome: 'vigenciaInicio', rotulo: 'Início da vigência', tipo: 'data', obrigatorio: true },
        ],
        valor: { vigenciaInicio: hoje() },
        confirmar: 'Registrar',
        salvar: v => this.service.criar({
          clinicaId: this.clinica()!.id, usuarioId: Number(v['usuarioId']), artNumero: String(v['artNumero']),
          artEmissao: (v['artEmissao'] as string) || undefined, artValidade: (v['artValidade'] as string) || undefined,
          artArquivo: (v['artArquivo'] as string) || undefined, vigenciaInicio: String(v['vigenciaInicio']), vigenciaFim: null,
        }),
      })),
    ).subscribe(ok => { if (ok) { this.snack.open('Responsável técnico registrado.', 'Fechar', { duration: 4000 }); this.carregar(); } });
  }

  /** Atualiza os dados da ART do RT vigente (renovação). */
  atualizarArt(rt: LinhaRt): void {
    this.dialogos.formulario({
      titulo: 'Atualizar ART', subtitulo: `${rt.nome} · ${rt.crmv}`, campos: camposArt,
      valor: { artNumero: rt.artNumero, artEmissao: rt.artEmissao ?? '', artValidade: rt.artValidade ?? '', artArquivo: rt.artArquivo ?? '' },
      salvar: v => {
        const { nome: _n, crmv: _c, ...registro } = rt;
        return this.service.atualizar(rt.id, { ...registro, artNumero: String(v['artNumero']), artEmissao: (v['artEmissao'] as string) || undefined,
          artValidade: (v['artValidade'] as string) || undefined, artArquivo: (v['artArquivo'] as string) || undefined });
      },
    }).subscribe(ok => { if (ok) { this.snack.open('ART atualizada.', 'Fechar', { duration: 4000 }); this.carregar(); } });
  }
}
