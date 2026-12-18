// RF-17: catálogo único de medicamentos para todas as clínicas. Busca por nome ou princípio ativo, cadastro, desativação
// (o item continua nas prescrições antigas) e importação em lote por CSV.
import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { DecimalPipe } from '@angular/common';
import { BehaviorSubject, catchError, filter, map, of, switchMap } from 'rxjs';
import { MatButtonModule } from '@angular/material/button';
import { MatCardModule } from '@angular/material/card';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatIconModule } from '@angular/material/icon';
import { MatInputModule } from '@angular/material/input';
import { MatSlideToggleModule } from '@angular/material/slide-toggle';
import { MatSnackBar } from '@angular/material/snack-bar';
import { MatTableModule } from '@angular/material/table';
import { MatTooltipModule } from '@angular/material/tooltip';
import { AtendimentoClinicoService } from '../../core/api/atendimento-clinico.service';
import { CatalogoService } from '../../core/api/catalogo.service';
import { Medicamento } from '../../core/models/atendimento.models';
import { mensagemDeErro } from '../../core/util/http-error';
import { DialogosService } from '../../shared/dialogs/dialogos.service';
import { PageHeaderComponent } from '../../shared/page-header/page-header.component';
import { StatusBadgeComponent } from '../../shared/status-badge/status-badge.component';
import { semAcento } from '../../core/util/texto';

const MODELO_CSV = 'nomeComercial;principioAtivo;classeTerapeutica;apresentacao;concentracao;unidadeConcentracao;controleEspecial\nDoxiciclina 100 mg;Doxiciclina;Antibiótico;Comprimido;100;mg/comprimido;não\n';

@Component({
  selector: 'app-medicamentos',
  imports: [DecimalPipe, MatButtonModule, MatCardModule, MatFormFieldModule, MatIconModule, MatInputModule, MatSlideToggleModule, MatTableModule, MatTooltipModule, PageHeaderComponent, StatusBadgeComponent],
  templateUrl: './medicamentos.component.html',
  styleUrl: './medicamentos.component.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class MedicamentosComponent {
  private readonly catalogo = inject(CatalogoService);
  private readonly atendimentos = inject(AtendimentoClinicoService);
  private readonly dialogos = inject(DialogosService);
  private readonly snack = inject(MatSnackBar);

  protected readonly colunas = ['nome', 'classe', 'apresentacao', 'controle', 'situacao', 'acoes'];
  protected readonly termo = signal('');
  protected readonly inativos = signal(false);
  private readonly recarga = new BehaviorSubject<void>(undefined);
  protected readonly lista = toSignal(this.recarga.pipe(switchMap(() => this.catalogo.medicamentos().pipe(map(l => l as Medicamento[] | null), catchError(() => of(null))))), { initialValue: [] as Medicamento[] | null });
  private readonly dominios = toSignal(this.atendimentos.dominios$.pipe(catchError(() => of(null))), { initialValue: null });
  protected readonly filtrados = computed(() => {
    const q = semAcento(this.termo().trim());
    return (this.lista() ?? []).filter(m => (this.inativos() || m.ativo) && (!q || semAcento(m.nomeComercial).includes(q) || semAcento(m.principioAtivo).includes(q)));
  });

  protected editar(m?: Medicamento): void {
    const d = this.dominios();
    this.dialogos.formulario({
      titulo: m ? 'Alterar medicamento' : 'Novo medicamento',
      campos: [
        { nome: 'nomeComercial', rotulo: 'Nome comercial', tipo: 'texto', obrigatorio: true, inteira: true },
        { nome: 'principioAtivo', rotulo: 'Princípio ativo', tipo: 'texto', obrigatorio: true },
        { nome: 'classeTerapeutica', rotulo: 'Classe terapêutica', tipo: 'texto' },
        { nome: 'apresentacao', rotulo: 'Apresentação farmacêutica', tipo: 'select', obrigatorio: true, opcoes: d?.apresentacoes ?? [] },
        { nome: 'concentracao', rotulo: 'Concentração', tipo: 'numero', obrigatorio: true, min: 0, passo: 0.001 },
        { nome: 'unidadeConcentracao', rotulo: 'Unidade', tipo: 'select', obrigatorio: true, opcoes: d?.unidadesConcentracao ?? [] },
        { nome: 'controleEspecial', rotulo: 'Medicamento de controle especial (receita em 2 vias)', tipo: 'checkbox' },
      ],
      valor: m ? { ...m } : { unidadeConcentracao: 'mg/mL', controleEspecial: false },
      confirmar: m ? 'Salvar alterações' : 'Incluir',
      salvar: v => this.catalogo.salvarMedicamento({ ...m, ...v, ativo: m?.ativo ?? true } as Partial<Medicamento>),
    }).pipe(filter(Boolean)).subscribe(() => { this.snack.open('Catálogo atualizado.', 'Fechar', { duration: 2500 }); this.recarga.next(); });
  }

  protected alternar(m: Medicamento): void {
    this.catalogo.alternarAtivo('medicamentos', m.id, !m.ativo).subscribe({
      next: () => { this.snack.open(m.ativo ? 'Desativado. Continua nas prescrições antigas.' : 'Reativado.', 'Fechar', { duration: 3000 }); this.recarga.next(); },
      error: e => this.snack.open(mensagemDeErro(e), 'Fechar', { duration: 6000 }),
    });
  }

  protected importar(input: HTMLInputElement): void {
    const f = input.files?.[0];
    input.value = '';
    if (!f) return;
    f.text().then(csv => this.catalogo.importarMedicamentos(csv).subscribe({
      next: r => {
        const erros = r.erros.length ? ` ${r.erros.length} linha(s) com erro: ${r.erros.slice(0, 3).map(x => `linha ${x.linha} (${x.motivo})`).join('; ')}${r.erros.length > 3 ? '…' : ''}` : '';
        this.snack.open(`Importação: ${r.incluidos} incluído(s), ${r.atualizados} atualizado(s).${erros}`, 'Fechar', { duration: 10000 });
        this.recarga.next();
      },
      error: e => this.snack.open(mensagemDeErro(e), 'Fechar', { duration: 8000 }),
    }));
  }

  protected baixarModelo(): void {
    const url = URL.createObjectURL(new Blob(['﻿' + MODELO_CSV], { type: 'text/csv;charset=utf-8' }));
    const a = Object.assign(document.createElement('a'), { href: url, download: 'modelo-medicamentos.csv' });
    a.click();
    URL.revokeObjectURL(url);
  }
}
