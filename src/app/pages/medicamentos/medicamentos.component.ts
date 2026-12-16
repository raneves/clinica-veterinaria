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
import { PageHeaderComponent } from '../../shared/page-header.component';
import { StatusBadgeComponent } from '../../shared/status-badge.component';
import { semAcento } from '../../core/util/texto';

const MODELO_CSV = 'nomeComercial;principioAtivo;classeTerapeutica;apresentacao;concentracao;unidadeConcentracao;controleEspecial\nDoxiciclina 100 mg;Doxiciclina;Antibiótico;Comprimido;100;mg/comprimido;não\n';

@Component({
  selector: 'app-medicamentos',
  imports: [DecimalPipe, MatButtonModule, MatCardModule, MatFormFieldModule, MatIconModule, MatInputModule, MatSlideToggleModule, MatTableModule, MatTooltipModule, PageHeaderComponent, StatusBadgeComponent],
  template: `
    <div class="pv-page">
      <app-page-header titulo="Catálogo de medicamentos" subtitulo="Catálogo único para todas as clínicas. Preenche a prescrição automaticamente e indica o controle especial."
                       [trilha]="[{ rotulo: 'Início', rota: '/inicio' }, { rotulo: 'Medicamentos' }]">
        <button mat-stroked-button (click)="baixarModelo()"><mat-icon>download</mat-icon>Modelo CSV</button>
        <button mat-stroked-button (click)="arquivo.click()"><mat-icon>upload_file</mat-icon>Importar CSV</button>
        <input #arquivo type="file" accept=".csv,text/csv" hidden (change)="importar(arquivo)">
        <button mat-flat-button (click)="editar()"><mat-icon>add</mat-icon>Novo medicamento</button>
      </app-page-header>
      <mat-card>
        <div class="pv-toolbar-busca">
          <mat-form-field appearance="outline" subscriptSizing="dynamic">
            <mat-icon matPrefix>search</mat-icon>
            <input #q matInput type="search" placeholder="Buscar por nome ou princípio ativo" aria-label="Buscar medicamento" [value]="termo()" (input)="termo.set(q.value)">
          </mat-form-field>
          <mat-slide-toggle [checked]="inativos()" (change)="inativos.set($event.checked)">Mostrar desativados</mat-slide-toggle>
          <span class="muted num">{{ filtrados().length }} itens</span>
        </div>
        @if (lista() === null) { <div class="pv-state erro"><mat-icon>error</mat-icon><p>Não foi possível carregar o catálogo.</p></div> }
        @else if (!filtrados().length) { <div class="pv-state"><mat-icon>medication</mat-icon><p>Nenhum medicamento encontrado para a busca.</p></div> }
        @else {
          <div class="pv-table-wrap">
            <table mat-table [dataSource]="filtrados()">
              <ng-container matColumnDef="nome"><th mat-header-cell *matHeaderCellDef>Nome comercial</th>
                <td mat-cell *matCellDef="let m"><b>{{ m.nomeComercial }}</b><span class="cell-sub">{{ m.principioAtivo }}</span></td></ng-container>
              <ng-container matColumnDef="classe"><th mat-header-cell *matHeaderCellDef>Classe terapêutica</th><td mat-cell *matCellDef="let m">{{ m.classeTerapeutica || '—' }}</td></ng-container>
              <ng-container matColumnDef="apresentacao"><th mat-header-cell *matHeaderCellDef>Apresentação</th>
                <td mat-cell *matCellDef="let m">{{ m.apresentacao }}<span class="cell-sub num">{{ m.concentracao | number: '1.0-3' : 'pt-BR' }} {{ m.unidadeConcentracao }}</span></td></ng-container>
              <ng-container matColumnDef="controle"><th mat-header-cell *matHeaderCellDef>Receita</th>
                <td mat-cell *matCellDef="let m">@if (m.controleEspecial) { <app-status-badge texto="Controle especial" tom="brand" /> } @else { Simples }</td></ng-container>
              <ng-container matColumnDef="situacao"><th mat-header-cell *matHeaderCellDef>Situação</th>
                <td mat-cell *matCellDef="let m"><app-status-badge [texto]="m.ativo ? 'Ativo' : 'Desativado'" [tom]="m.ativo ? 'success' : 'neutral'" /></td></ng-container>
              <ng-container matColumnDef="acoes"><th mat-header-cell *matHeaderCellDef><span class="sr-only">Ações</span></th>
                <td mat-cell *matCellDef="let m">
                  <button mat-icon-button (click)="editar(m)" matTooltip="Alterar" [attr.aria-label]="'Alterar ' + m.nomeComercial"><mat-icon>edit</mat-icon></button>
                  <button mat-icon-button (click)="alternar(m)" [matTooltip]="m.ativo ? 'Desativar' : 'Reativar'"><mat-icon>{{ m.ativo ? 'block' : 'settings_backup_restore' }}</mat-icon></button>
                </td></ng-container>
              <tr mat-header-row *matHeaderRowDef="colunas"></tr>
              <tr mat-row *matRowDef="let row; columns: colunas" [class.inativo]="!row.ativo"></tr>
            </table>
          </div>
        }
      </mat-card>
    </div>
  `,
  styles: [':host { display: block; } .muted { color: var(--pv-text-muted); font-size: 13.5px; } tr.inativo td { color: var(--pv-text-subtle); }'],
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
