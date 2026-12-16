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
import { ArquivoService, tamanhoLegivel } from '../../../core/api/arquivo.service';
import { RequisitosService } from '../../../core/api/requisitos.service';
import { StatusBadgeComponent } from '../../../shared/status-badge.component';
import { AtendimentoStore } from '../atendimento.store';

@Component({
  selector: 'app-secao-consentimento',
  imports: [DatePipe, ReactiveFormsModule, RouterLink, MatButtonModule, MatButtonToggleModule, MatFormFieldModule, MatIconModule, MatInputModule, StatusBadgeComponent],
  template: `
    @if (store.dados(); as d) {
      <section>
        <div class="bloco-titulo"><h3>TCLE (termo de consentimento)</h3>
          <app-status-badge [texto]="d.atendimento.tcle?.assinado ? 'TCLE registrado' : 'Sem TCLE'" [tom]="d.atendimento.tcle?.assinado ? 'success' : 'warning'" /></div>
        @if (d.atendimento.tcle; as t) {
          <p class="linha"><mat-icon>task_alt</mat-icon>Assinado em <b>{{ t.data | date: 'dd/MM/yyyy' }}</b>, termo <b>versão {{ t.versaoTermo }}</b>@if (t.responsavel) { · por {{ t.responsavel.nome }} (responsável principal) }.
            Registrado por {{ t.registradoPor.nome }} em {{ t.registradoEm | date: 'dd/MM/yyyy HH:mm' }}.
            <button mat-button type="button" (click)="abrir(t.arquivoId, t.arquivoNome)"><mat-icon>picture_as_pdf</mat-icon>Abrir arquivo</button></p>
        } @else { <p class="muted">O TCLE deste atendimento ainda não foi registrado. Só o responsável principal assina.</p> }

        @if (podeRegistrar()) {
          <form [formGroup]="form" (ngSubmit)="registrar()" novalidate class="form">
            <mat-form-field><mat-label>Data da assinatura</mat-label><input matInput type="date" formControlName="data" [max]="hoje" required></mat-form-field>
            <mat-form-field><mat-label>Versão do termo</mat-label><input matInput formControlName="versaoTermo" placeholder="Ex.: 1.0" required></mat-form-field>
            <div class="arq">
              <button mat-stroked-button type="button" (click)="seletor.click()"><mat-icon>attach_file</mat-icon>{{ arquivo() ? 'Trocar arquivo' : 'Anexar TCLE assinado' }}</button>
              @if (arquivo(); as f) { <span class="escolhido">{{ f.name }} <small>{{ tamanho(f.size) }}</small></span> } @else { <span class="muted">PDF ou imagem, até 20 MB.</span> }
              <input #seletor type="file" accept="application/pdf,image/*" hidden (change)="escolher($event)">
            </div>
            @if (erro()) { <p class="erro" role="alert"><mat-icon>error</mat-icon>{{ erro() }}</p> }
            <div><button mat-flat-button type="submit" [disabled]="salvando()"><mat-icon>save</mat-icon>{{ d.atendimento.tcle ? 'Registrar novo TCLE' : 'Registrar TCLE' }}</button></div>
          </form>
        }
      </section>

      <section>
        <h3>Autorização de uso em pesquisa e ensino</h3>
        <p class="linha"><app-status-badge [texto]="d.animal.consentimento.pesquisa ? 'Pesquisa: autorizada' : 'Pesquisa: não autorizada'" [tom]="d.animal.consentimento.pesquisa ? 'success' : 'neutral'" />
          <app-status-badge [texto]="d.animal.consentimento.ensino ? 'Ensino: autorizado' : 'Ensino: não autorizado'" [tom]="d.animal.consentimento.ensino ? 'success' : 'neutral'" />
          <span class="muted">Sem autorização o caso não entra em exportações nem indicadores de pesquisa e ensino. Altere no <a [routerLink]="['/animais', d.animal.id, 'editar']">cadastro do paciente</a>.</span></p>
      </section>

      <section>
        <h3>Potencial para relato de caso</h3>
        @if (d.atendimento.relatoCaso; as r) {
          <p class="linha"><mat-icon>{{ r.marcado ? 'bookmark_added' : 'bookmark_border' }}</mat-icon><b>{{ r.marcado ? 'Marcado como potencial relato de caso' : 'Marcado como sem potencial para relato' }}</b>
            por {{ r.por.nome }} em {{ r.em | date: 'dd/MM/yyyy HH:mm' }}: “{{ r.justificativa }}”</p>
        } @else { <p class="muted">Ainda sem marcação.</p> }
        @if (store.ehVeterinario()) {
          <form [formGroup]="formRelato" (ngSubmit)="marcar()" novalidate class="form">
            <mat-button-toggle-group formControlName="marcado" aria-label="Potencial para relato de caso" hideSingleSelectionIndicator>
              <mat-button-toggle [value]="true">Sim</mat-button-toggle><mat-button-toggle [value]="false">Não</mat-button-toggle>
            </mat-button-toggle-group>
            <mat-form-field class="inteira"><mat-label>Justificativa</mat-label><textarea matInput rows="2" formControlName="justificativa" required></textarea></mat-form-field>
            @if (erroRelato()) { <p class="erro" role="alert"><mat-icon>error</mat-icon>{{ erroRelato() }}</p> }
            <div><button mat-flat-button type="submit" [disabled]="formRelato.invalid || formRelato.value.marcado === null"><mat-icon>save</mat-icon>Registrar marcação</button></div>
          </form>
        } @else { <p class="muted">Só professor ou médico-veterinário com CRMV marca o caso.</p> }
      </section>
    }
  `,
  styleUrl: './secoes.scss',
  styles: [`
    :host { display: flex; flex-direction: column; gap: 16px; }
    section { display: flex; flex-direction: column; gap: 8px; } h3 { margin: 0; font-size: 15px; }
    .linha { display: flex; flex-wrap: wrap; gap: 8px; align-items: center; margin: 0; }
    .form { display: flex; flex-wrap: wrap; gap: 12px; align-items: flex-start; } .inteira { width: 100%; max-width: 560px; }
    .arq { display: flex; flex-wrap: wrap; gap: 8px; align-items: center; margin-top: 6px; } .escolhido small { color: var(--pv-text-subtle); }
    .erro { display: flex; gap: 6px; align-items: center; margin: 0; color: var(--pv-danger); width: 100%; }
  `],
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class SecaoConsentimentoComponent {
  protected readonly store = inject(AtendimentoStore);
  private readonly req = inject(RequisitosService);
  private readonly arquivos = inject(ArquivoService);
  private readonly fb = inject(FormBuilder);
  protected readonly tamanho = tamanhoLegivel;
  protected readonly hoje = new Date().toISOString().slice(0, 10);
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
