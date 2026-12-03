import { DatePipe } from '@angular/common';
import { ChangeDetectionStrategy, Component, computed, inject } from '@angular/core';
import { MAT_DIALOG_DATA, MatDialogModule } from '@angular/material/dialog';
import { MatButtonModule } from '@angular/material/button';
import { MatIconModule } from '@angular/material/icon';
import { EmpresaCnpj } from '../../core/api/cnpj.service';
import { mascara } from '../../core/util/mascaras';
import { CnpjPipe } from '../../shared/formato.pipes';
import { StatusBadgeComponent, TomBadge } from '../../shared/status-badge.component';

/** Detalhes da empresa consultada pelo CNPJ. Só leitura; fecha com `true` quando o usuário escolhe usar o endereço. */
@Component({
  selector: 'app-empresa-detalhes-dialog',
  imports: [DatePipe, CnpjPipe, MatDialogModule, MatButtonModule, MatIconModule, StatusBadgeComponent],
  template: `
    <h2 mat-dialog-title>Detalhes da empresa</h2>
    <mat-dialog-content>
      <p class="aviso"><mat-icon>info</mat-icon>Dados da Receita Federal, consultados agora, só para conferência. Não são salvos no cadastro.</p>

      <div class="cab">
        <b>{{ e.razaoSocial || '—' }}</b>
        @if (e.nomeFantasia) { <span>{{ e.nomeFantasia }}</span> }
        <app-status-badge [texto]="e.situacao || 'Situação não informada'" [tom]="tom()" />
      </div>

      <dl class="grade">
        <div><dt>CNPJ</dt><dd class="num">{{ e.cnpj | cnpj }}</dd></div>
        <div><dt>Situação cadastral</dt><dd>{{ e.situacao || '—' }}@if (e.dataSituacao) { <span class="sub"> desde {{ e.dataSituacao | date: 'dd/MM/yyyy' }}</span> }</dd></div>
        <div><dt>Abertura</dt><dd>{{ e.abertura ? (e.abertura | date: 'dd/MM/yyyy') : '—' }}</dd></div>
        <div><dt>Porte</dt><dd>{{ e.porte || '—' }}</dd></div>
        <div class="larga"><dt>Natureza jurídica</dt><dd>{{ e.naturezaJuridica || '—' }}</dd></div>
        <div class="larga"><dt>Atividade principal</dt><dd>{{ e.atividade || '—' }}</dd></div>
        <div class="larga"><dt>Endereço</dt><dd>{{ endereco() || '—' }}</dd></div>
      </dl>
    </mat-dialog-content>
    <mat-dialog-actions align="end">
      <button mat-button mat-dialog-close>Fechar</button>
      @if (temEndereco()) { <button mat-flat-button [mat-dialog-close]="true"><mat-icon>place</mat-icon>Usar endereço da empresa</button> }
    </mat-dialog-actions>
  `,
  styles: [`
    :host { display: block; min-width: min(560px, 88vw); color: var(--pv-text); }
    .aviso { display: flex; gap: 8px; align-items: flex-start; margin: 0 0 16px; padding: 10px 12px; border-radius: var(--pv-radius); background: var(--pv-info-bg); color: var(--pv-info-fg); font-size: 13px; mat-icon { flex: none; font-size: 18px; width: 18px; height: 18px; } }
    .cab { display: flex; flex-direction: column; align-items: flex-start; gap: 2px; margin-bottom: 16px; b { font-size: 17px; font-weight: 600; } span { color: var(--pv-text-muted); } app-status-badge { margin-top: 6px; } }
    .grade { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 14px 20px; margin: 0;
      dt { font-size: 11.5px; font-weight: 600; letter-spacing: .06em; text-transform: uppercase; color: var(--pv-text-muted); }
      dd { margin: 2px 0 0; font-weight: 500; } .sub { color: var(--pv-text-muted); font-weight: 400; } .larga { grid-column: 1 / -1; } }
    @media (max-width: 520px) { .grade { grid-template-columns: 1fr; } }
  `],
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class EmpresaDetalhesDialogComponent {
  protected readonly e = inject<EmpresaCnpj>(MAT_DIALOG_DATA);

  protected readonly tom = computed<TomBadge>(() => {
    if (/ativ/i.test(this.e.situacao)) return 'success';
    if (/suspens|inapt/i.test(this.e.situacao)) return 'warning';
    if (/baix|nul/i.test(this.e.situacao)) return 'danger';
    return 'neutral';
  });

  protected readonly temEndereco = computed(() => !!(this.e.logradouro || this.e.cep));

  protected readonly endereco = computed(() => {
    const via = [this.e.logradouro, this.e.numero, this.e.complemento].filter(Boolean).join(', ');
    const local = [this.e.bairro, [this.e.municipio, this.e.uf].filter(Boolean).join('/')].filter(Boolean).join(' · ');
    return [via, local, this.e.cep ? `CEP ${mascara.cep(this.e.cep)}` : ''].filter(Boolean).join(' — ');
  });
}
