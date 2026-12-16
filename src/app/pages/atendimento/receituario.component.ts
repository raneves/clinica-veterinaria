// RF-19 (receituário simples) e RF-20 (controle especial em 2 vias: farmácia e responsável, com comprador e fornecedor em branco).
// O conteúdo vem do registro emitido (não muda depois). Para guardar em PDF, use Imprimir > Salvar como PDF.
import { ChangeDetectionStrategy, Component, computed, inject, input } from '@angular/core';
import { DatePipe, DecimalPipe } from '@angular/common';
import { toObservable, toSignal } from '@angular/core/rxjs-interop';
import { RouterLink } from '@angular/router';
import { MatButtonModule } from '@angular/material/button';
import { MatIconModule } from '@angular/material/icon';
import { catchError, map, of, switchMap } from 'rxjs';
import { AtendimentoClinicoService } from '../../core/api/atendimento-clinico.service';
import { RequisitosService } from '../../core/api/requisitos.service';
import { ItemPrescricao, Receituario } from '../../core/models/atendimento.models';
import { CpfPipe, TelefonePipe } from '../../shared/formato.pipes';
import { unidadeVolume } from './secoes/secao-prescricao.component';
import { AvatarComponent } from '../../shared/avatar.component';

@Component({
  selector: 'app-receituario',
  imports: [DatePipe, DecimalPipe, RouterLink, MatButtonModule, MatIconModule, CpfPipe, TelefonePipe, AvatarComponent],
  template: `
    @let r = receita();
    @if (r === undefined) { <p class="msg">Carregando…</p> }
    @else if (r === null) {
      <div class="pv-state erro" role="alert"><mat-icon>error</mat-icon><p>Receituário não encontrado.</p>
        <a mat-stroked-button routerLink="/atendimentos">Voltar para os atendimentos</a></div>
    }
    @else {
      <div class="barra-acoes nao-imprimir">
        <a mat-button [routerLink]="['/atendimentos', r.numeroAtendimento]"><mat-icon>arrow_back</mat-icon>Voltar ao atendimento</a>
        <button mat-flat-button (click)="imprimir()"><mat-icon>print</mat-icon>Imprimir ou salvar em PDF</button>
      </div>
      @for (via of r.vias; track via; let i = $index) {
        <article class="folha">
          <header>
            <!-- RF-19, RF-20 e RF-41: logomarca da clínica no cabeçalho -->
            @if (r.clinica.logoId) { <app-avatar class="logo" [fotoId]="r.clinica.logoId" tipo="logo" [tamanho]="64" [nome]="r.clinica.nome" /> }
            <div class="clinica">
              <h1>{{ r.clinica.nome }}</h1>
              <p>{{ r.clinica.ies }}@if (r.clinica.cnpj) { · CNPJ {{ r.clinica.cnpj }} }</p>
              <p>{{ r.clinica.endereco }}@if (r.clinica.endereco) { · } {{ r.clinica.cidade }}/{{ r.clinica.uf }}@if (r.clinica.telefone) { · {{ r.clinica.telefone | telefone }} }</p>
              @if (r.clinica.rt) { <p>Responsável técnico: {{ r.clinica.rt.nome }} · {{ r.clinica.rt.crmv }}</p> }
            </div>
            <div class="tipo">
              <b>{{ r.tipo === 'Controle especial' ? 'Receituário de controle especial' : 'Receituário' }}</b>
              @if (r.tipo === 'Controle especial') { <span>{{ i + 1 }}ª via · {{ via }}</span> }
              <span class="num">Atendimento {{ r.numeroAtendimento }}</span>
            </div>
          </header>

          <section class="ident">
            <div><span class="rot">Responsável (proprietário)</span><b>{{ r.responsavel.nome }}</b>
              <span>CPF {{ r.responsavel.cpf | cpf }} · {{ r.responsavel.telefone | telefone }}</span>
              <span>{{ r.responsavel.endereco }}@if (r.responsavel.endereco) { · } {{ r.responsavel.municipio }}/{{ r.responsavel.uf }}</span></div>
            <div><span class="rot">Paciente</span><b>{{ r.paciente.nome }}</b>
              <span>{{ r.paciente.especie }}@if (r.paciente.raca) { · {{ r.paciente.raca }} } · {{ r.paciente.sexo === 'M' ? 'macho' : 'fêmea' }}@if (r.paciente.pesoKg) { · {{ r.paciente.pesoKg | number: '1.2-2' : 'pt-BR' }} kg }</span>
              <span>Prontuário {{ r.paciente.prontuario }}</span></div>
          </section>

          <ol class="itens">
            @for (p of r.itens; track p.id) {
              <li>
                <div class="med"><b>{{ p.medicamento }}</b> <span>({{ p.principioAtivo }}) · {{ p.apresentacao }} {{ p.concentracao }} {{ p.unidadeConcentracao }}</span><span class="qtd">{{ p.quantidadeTotal }}</span></div>
                <div>Uso {{ p.via }}: {{ p.dose }}@if (p.volume) { ({{ p.volume | number: '1.0-2' : 'pt-BR' }} {{ unidade(p.unidadeConcentracao) }} por administração) }, {{ p.frequencia }}, por {{ p.duracao }}.</div>
                @if (p.observacao) { <div class="obs">{{ p.observacao }}</div> }
              </li>
            }
          </ol>

          <!-- RF-46: orientações práticas ao responsável (só na via que fica com ele) -->
          @if (via === 'Responsável') {
            <section class="orientacoes">
              <h2>Orientações ao responsável</h2>
              <ul>
                @for (p of r.itens; track p.id) {
                  <li><b>{{ p.medicamento }}</b>: dar {{ p.dose }}@if (p.volume) { ({{ p.volume | number: '1.0-2' : 'pt-BR' }} {{ unidade(p.unidadeConcentracao) }}) } por via {{ p.via.toLowerCase() }}.
                    {{ horarios(p) }} {{ duracao(p, r.emitidoEm) }}</li>
                }
              </ul>
              <p class="aviso-orient">Não interrompa nem troque o medicamento sem falar com a clínica. Em caso de vômito, reação ou piora, procure a clínica: {{ r.clinica.telefone ? (r.clinica.telefone | telefone) : r.clinica.nome }}.</p>
            </section>
          }

          <footer>
            <p>{{ r.clinica.cidade }}/{{ r.clinica.uf }}, {{ r.emitidoEm | date: "dd 'de' MMMM 'de' yyyy, HH:mm" }}</p>
            <div class="assinatura"><span></span><b>{{ r.prescritor.nome }}</b><small>Médico(a)-veterinário(a) · {{ r.prescritor.crmv }}</small></div>
            @if (codigo()) { <p class="verificacao">Código de verificação: <b class="num">{{ codigo() }}</b> · confira em Receituários › verificar</p> }
            @if (r.tipo === 'Controle especial') {
              <div class="caixas">
                <div class="caixa"><b>Identificação do comprador</b><span>Nome:</span><span>RG / órgão emissor:</span><span>Endereço:</span><span>Cidade / UF:</span><span>Telefone:</span></div>
                <div class="caixa"><b>Identificação do fornecedor</b><span></span><span></span><span>Assinatura do farmacêutico:</span><span>Data:</span></div>
              </div>
            }
          </footer>
        </article>
      }
    }
  `,
  styles: [`
    :host { display: block; padding: 16px; background: var(--pv-bg); }
    .msg { text-align: center; color: var(--pv-text-muted); padding: 48px; }
    .barra-acoes { max-width: 210mm; margin: 0 auto 12px; display: flex; justify-content: space-between; }
    .folha { max-width: 210mm; min-height: 270mm; margin: 0 auto 16px; padding: 14mm 16mm; background: #fff; box-shadow: var(--pv-shadow-2); color: #111; display: flex; flex-direction: column; gap: 14px; font-size: 13px; }
    header { display: flex; justify-content: space-between; gap: 16px; border-bottom: 2px solid #111; padding-bottom: 10px;
      h1 { margin: 0 0 2px; font-size: 18px; } p { margin: 0; font-size: 12px; }
      .logo { flex: none; align-self: center; } .clinica { flex: 1; min-width: 0; }
      .tipo { text-align: right; display: flex; flex-direction: column; gap: 2px; b { font-size: 15px; text-transform: uppercase; } } }
    .ident { display: grid; grid-template-columns: 1fr 1fr; gap: 16px; > div { display: flex; flex-direction: column; gap: 2px; } .rot { font-size: 11px; text-transform: uppercase; color: #555; } }
    .itens { margin: 8px 0 0; padding-left: 20px; display: flex; flex-direction: column; gap: 14px; flex: 1;
      .med { display: flex; gap: 6px; flex-wrap: wrap; .qtd { margin-left: auto; font-weight: 600; } } .obs { font-style: italic; color: #333; } }
    .orientacoes { border: 1px solid #999; border-radius: 4px; padding: 8px 12px; h2 { margin: 0 0 4px; font-size: 13px; text-transform: uppercase; } ul { margin: 0; padding-left: 18px; display: flex; flex-direction: column; gap: 4px; } .aviso-orient { margin: 6px 0 0; font-size: 11.5px; color: #333; } }
    .verificacao { font-size: 11px; color: #333; }
    footer { display: flex; flex-direction: column; gap: 18px; p { margin: 0; text-align: right; } }
    .assinatura { align-self: center; display: flex; flex-direction: column; align-items: center; gap: 2px; min-width: 300px; span { width: 100%; border-top: 1px solid #111; margin-bottom: 4px; } }
    .caixas { display: grid; grid-template-columns: 1fr 1fr; gap: 12px; }
    .caixa { border: 1px solid #111; padding: 8px 10px; display: flex; flex-direction: column; gap: 10px; min-height: 120px; span { border-bottom: 1px dotted #999; min-height: 14px; font-size: 11.5px; } }
    @media print {
      :host { padding: 0; background: #fff; }
      .nao-imprimir { display: none !important; }
      .folha { box-shadow: none; margin: 0; min-height: auto; padding: 0; break-after: page; }
      .folha:last-child { break-after: auto; }
    }
  `],
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ReceituarioComponent {
  /** Vem da rota `/receituarios/:id`. */
  readonly id = input.required<string>();
  private readonly service = inject(AtendimentoClinicoService);
  /** `undefined` = carregando, `null` = não encontrado. */
  protected readonly receita = toSignal(toObservable(this.id).pipe(
    switchMap(id => this.service.receituario(id).pipe(map(r => r as Receituario | null), catchError(() => of(null)))),
  ));
  protected readonly vias = computed(() => this.receita()?.vias ?? []);
  private readonly req = inject(RequisitosService);
  /** RNF-07: código que prova que o receituário emitido não foi alterado. */
  protected readonly codigo = toSignal(toObservable(this.id).pipe(switchMap(id => this.req.verificacao(Number(id)).pipe(map(v => v.codigo), catchError(() => of(''))))), { initialValue: '' });

  /** Horários sugeridos pela frequência (a clínica orienta; o responsável ajusta à sua rotina). */
  protected horarios(p: ItemPrescricao): string {
    const f = p.frequencia.toUpperCase();
    if (f.startsWith('SID')) return 'Uma vez ao dia, de manhã (por exemplo, às 08:00).';
    if (f.startsWith('BID')) return 'A cada 12 horas (por exemplo, às 08:00 e às 20:00).';
    if (f.startsWith('TID')) return 'A cada 8 horas (por exemplo, às 06:00, 14:00 e 22:00).';
    if (f.startsWith('QID')) return 'A cada 6 horas (por exemplo, às 06:00, 12:00, 18:00 e 00:00).';
    if (f.includes('48')) return 'Um dia sim, um dia não, sempre no mesmo horário.';
    if (f.startsWith('SEMANAL')) return 'Uma vez por semana, sempre no mesmo dia.';
    if (f.includes('ÚNICA') || f.includes('UNICA')) return 'Dose única.';
    return `${p.frequencia}.`;
  }
  /** Quantos dias e até quando (a partir da data da receita). */
  protected duracao(p: ItemPrescricao, emitidoEm: string): string {
    const n = Number(/\d+/.exec(p.duracao)?.[0]);
    if (!n || !/dia/i.test(p.duracao)) return `Duração: ${p.duracao}.`;
    const fim = new Date(emitidoEm); fim.setDate(fim.getDate() + n - 1);
    return `Por ${n} dia${n > 1 ? 's' : ''}, até ${fim.toLocaleDateString('pt-BR')}.`;
  }
  protected readonly unidade = unidadeVolume;
  protected imprimir(): void { window.print(); }
}
