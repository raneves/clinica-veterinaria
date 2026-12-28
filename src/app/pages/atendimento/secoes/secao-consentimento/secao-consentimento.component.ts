// RF-29 (TCLE assinado: data, versão do termo e arquivo), RF-30 (autorização de pesquisa e ensino, lida do paciente) e
// RF-31 (potencial para relato de caso, marcado por professor / médico-veterinário).
import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { DatePipe } from '@angular/common';
import { FormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { MatButtonModule } from '@angular/material/button';
import { MatButtonToggleModule } from '@angular/material/button-toggle';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatIconModule } from '@angular/material/icon';
import { MatInputModule } from '@angular/material/input';
import { RouterLink } from '@angular/router';
import { switchMap } from 'rxjs';
import { ArquivoService, tamanhoLegivel } from '../../../../core/api/arquivo.service';
import { RequisitosService } from '../../../../core/api/requisitos.service';
import { StatusBadgeComponent } from '../../../../shared/status-badge/status-badge.component';
import { AtendimentoStore } from '../../atendimento.store';
import { hojeIso } from '../../../../core/util/data';

@Component({
  selector: 'app-secao-consentimento',
  imports: [DatePipe, ReactiveFormsModule, RouterLink, MatButtonModule, MatButtonToggleModule, MatFormFieldModule, MatIconModule, MatInputModule, StatusBadgeComponent],
  templateUrl: './secao-consentimento.component.html',
  styleUrls: ['../secoes.css', './secao-consentimento.component.css'],
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class SecaoConsentimentoComponent {
  protected readonly store = inject(AtendimentoStore);
  private readonly req = inject(RequisitosService);
  private readonly arquivos = inject(ArquivoService);
  private readonly fb = inject(FormBuilder);
  protected readonly tamanho = tamanhoLegivel;
  protected readonly hoje = hojeIso();
  protected readonly arquivo = signal<File | null>(null);
  protected readonly salvando = signal(false);
  protected readonly erro = signal('');
  protected readonly erroRelato = signal('');
  protected readonly podeRegistrar = computed(() => ['recepcao', 'aluno', 'professor', 'rt'].includes(this.store.perfil() ?? ''));
  protected readonly form = this.fb.nonNullable.group({ data: [this.hoje, Validators.required], versaoTermo: ['', Validators.required] });
  protected readonly formRelato = this.fb.group({ marcado: this.fb.control<boolean | null>(null), justificativa: ['', Validators.required] });

  protected escolher(ev: Event): void {
    const input = ev.target as HTMLInputElement;
    this.arquivo.set(input.files?.[0] ?? null);
    input.value = '';
  }
  protected abrir(id: string, nome: string): void { this.arquivos.abrir(id, nome); }

  protected registrar(): void {
    const a = this.store.atendimento();
    const f = this.arquivo();
    this.erro.set('');
    if (this.form.invalid) { this.form.markAllAsTouched(); this.erro.set('Informe a data e a versão do termo.'); return; }
    if (!a || !f) { this.erro.set('Anexe o arquivo do TCLE assinado.'); return; }
    this.salvando.set(true);
    const v = this.form.getRawValue();
    this.arquivos.enviarTcle(f).pipe(switchMap(info => this.req.registrarTcle(a.id, { data: v.data, versaoTermo: v.versaoTermo.trim(), arquivoId: info.id }))).subscribe({
      next: novo => { this.salvando.set(false); this.arquivo.set(null); this.form.patchValue({ versaoTermo: '' }); this.store.dados.update(d => (d ? { ...d, atendimento: { ...d.atendimento, tcle: novo.tcle }, animal: { ...d.animal, consentimento: { ...d.animal.consentimento, tcle: true } } } : d)); this.store.aviso('TCLE registrado.'); },
      error: e => { this.salvando.set(false); this.erro.set(e instanceof Error && !('error' in e) ? e.message : (e?.error?.message ?? 'Não foi possível registrar o TCLE.')); },
    });
  }

  protected marcar(): void {
    const a = this.store.atendimento();
    const v = this.formRelato.getRawValue();
    this.erroRelato.set('');
    if (!a || v.marcado === null) return;
    this.req.marcarRelato(a.id, v.marcado, v.justificativa ?? '').subscribe({
      next: novo => { this.store.dados.update(d => (d ? { ...d, atendimento: { ...d.atendimento, relatoCaso: novo.relatoCaso } } : d)); this.formRelato.reset(); this.store.aviso('Marcação registrada.'); },
      error: e => this.erroRelato.set(e?.error?.message ?? 'Não foi possível registrar.'),
    });
  }
}
