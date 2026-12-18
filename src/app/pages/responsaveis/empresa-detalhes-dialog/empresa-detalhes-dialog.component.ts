import { DatePipe } from '@angular/common';
import { ChangeDetectionStrategy, Component, computed, inject } from '@angular/core';
import { MAT_DIALOG_DATA, MatDialogModule } from '@angular/material/dialog';
import { MatButtonModule } from '@angular/material/button';
import { MatIconModule } from '@angular/material/icon';
import { EmpresaCnpj } from '../../../core/api/cnpj.service';
import { mascara } from '../../../core/util/mascaras';
import { CnpjPipe } from '../../../shared/pipes/formato.pipes';
import { StatusBadgeComponent, TomBadge } from '../../../shared/status-badge/status-badge.component';

/** Detalhes da empresa consultada pelo CNPJ. Só leitura; fecha com `true` quando o usuário escolhe usar o endereço. */
@Component({
  selector: 'app-empresa-detalhes-dialog',
  imports: [DatePipe, CnpjPipe, MatDialogModule, MatButtonModule, MatIconModule, StatusBadgeComponent],
  templateUrl: './empresa-detalhes-dialog.component.html',
  styleUrl: './empresa-detalhes-dialog.component.css',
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
