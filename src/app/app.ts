import { DOCUMENT } from '@angular/common';
import { Component, computed, effect, inject, signal, untracked } from '@angular/core';
import { takeUntilDestroyed, toSignal } from '@angular/core/rxjs-interop';
import { NavigationEnd, Router, RouterLink, RouterLinkActive, RouterOutlet } from '@angular/router';
import { catchError, filter, map, of, startWith, switchMap } from 'rxjs';
import { MatButtonModule } from '@angular/material/button';
import { MatIconModule } from '@angular/material/icon';
import { MatMenuModule } from '@angular/material/menu';
import { MatTooltipModule } from '@angular/material/tooltip';
import { environment } from '../environments/environment';
import { AuthService, ConfigPublica } from './core/auth/auth.service';
import { perfisDe } from './core/auth/acesso';
import { AtendimentoClinicoService } from './core/api/atendimento-clinico.service';
import { Notificacao } from './core/models/atendimento.models';
import { Perfil } from './core/models/inicio.models';
import { AvatarComponent } from './shared/avatar/avatar.component';
import { MarcaInstituicaoComponent } from './shared/marca-instituicao/marca-instituicao.component';

interface ItemMenu { rotulo: string; icone: string; rota: string; /** Se informado, só esses perfis veem o item. */ perfis?: Perfil[]; }
/** Grupo com submenu. Se sobrar só um item visível para o perfil, ele aparece como link simples. */
interface GrupoMenu { rotulo: string; icone: string; itens: ItemMenu[]; }
type EntradaMenu = ItemMenu | GrupoMenu;
const ehGrupo = (e: EntradaMenu): e is GrupoMenu => 'itens' in e;

@Component({
  selector: 'app-root',
  imports: [RouterOutlet, RouterLink, RouterLinkActive, MatButtonModule, MatIconModule, MatMenuModule, MatTooltipModule, AvatarComponent, MarcaInstituicaoComponent],
  templateUrl: './app.html',
  styleUrl: './app.css',
})
export class App {
  protected readonly auth = inject(AuthService);
  private readonly router = inject(Router);
  protected readonly nomeSistema = environment.appName;

  protected readonly menu: EntradaMenu[] = [
    { rotulo: 'Início', icone: 'home', rota: '/inicio' },
    {
      rotulo: 'Atendimento', icone: 'medical_services', itens: [
        { rotulo: 'Buscar paciente', icone: 'search', rota: '/pacientes', perfis: perfisDe('/pacientes') },
        { rotulo: 'Abrir atendimento', icone: 'add_circle', rota: '/atendimentos/novo', perfis: ['recepcao', 'aluno', 'professor', 'admin'] },
        { rotulo: 'Atendimentos', icone: 'list_alt', rota: '/atendimentos', perfis: ['recepcao', 'professor', 'admin'] },
        { rotulo: 'Meus atendimentos', icone: 'assignment_ind', rota: '/meus-atendimentos', perfis: ['aluno'] },
        { rotulo: 'Fila de revisão', icone: 'rate_review', rota: '/revisao', perfis: ['professor', 'admin'] },
        { rotulo: 'Agenda', icone: 'calendar_month', rota: '/agenda', perfis: perfisDe('/agenda') },
        { rotulo: 'Retornos', icone: 'event_repeat', rota: '/retornos', perfis: ['recepcao', 'professor', 'admin'] },
        { rotulo: 'Ficha do animal', icone: 'assignment', rota: '/ficha-animal', perfis: perfisDe('/ficha-animal') },
      ],
    },
    {
      rotulo: 'Cadastros', icone: 'folder_shared', itens: [
        { rotulo: 'Responsáveis', icone: 'groups', rota: '/responsaveis', perfis: perfisDe('/responsaveis') },
        { rotulo: 'Pacientes', icone: 'pets', rota: '/animais', perfis: perfisDe('/animais') },
        { rotulo: 'Responsável técnico', icone: 'workspace_premium', rota: '/responsavel-tecnico', perfis: ['rt', 'admin', 'coord'] },
      ],
    },
    {
      rotulo: 'Acompanhamento', icone: 'insights', itens: [
        { rotulo: 'Meu portfólio', icone: 'school', rota: '/portfolio', perfis: ['aluno'] },
        { rotulo: 'Indicadores', icone: 'insights', rota: '/indicadores', perfis: ['coord', 'pesquisador', 'rt', 'admin'] },
        { rotulo: 'Pesquisa e relatos', icone: 'science', rota: '/pesquisa', perfis: ['professor', 'rt', 'coord', 'pesquisador', 'admin'] },
        { rotulo: 'Gestão docente', icone: 'supervisor_account', rota: '/gestao-docente', perfis: ['coord', 'rt', 'admin'] },
        { rotulo: 'Produção por aluno', icone: 'school', rota: '/portfolio', perfis: ['coord', 'professor', 'rt', 'admin'] },
      ],
    },
    {
      rotulo: 'Administração', icone: 'admin_panel_settings', itens: [
        { rotulo: 'Usuários', icone: 'manage_accounts', rota: '/usuarios', perfis: ['admin'] },
        { rotulo: 'Clínicas', icone: 'domain', rota: '/clinicas', perfis: ['admin'] },
        { rotulo: 'Catálogo de medicamentos', icone: 'medication', rota: '/medicamentos', perfis: ['admin'] },
        { rotulo: 'Avisos e agenda', icone: 'notifications_active', rota: '/avisos', perfis: ['admin'] },
        { rotulo: 'Auditoria', icone: 'fact_check', rota: '/auditoria', perfis: ['admin'] },
        { rotulo: 'Listas e faixas', icone: 'tune', rota: '/listas', perfis: ['admin', 'professor', 'rt'] },
      ],
    },
  ];

  /** Menu do perfil atual: itens e grupos sem nada visível somem; grupo com um só item vira link. */
  protected readonly itensMenu = computed<EntradaMenu[]>(() => {
    const perfil = this.auth.perfil();
    const visivel = (i: ItemMenu) => !i.perfis || (!!perfil && i.perfis.includes(perfil));
    const saida: EntradaMenu[] = [];
    for (const e of this.menu) {
      if (!ehGrupo(e)) { if (visivel(e)) saida.push(e); continue; }
      const itens = e.itens.filter(visivel);
      if (itens.length === 1) saida.push(itens[0]);
      else if (itens.length > 1) saida.push({ ...e, itens });
    }
    return saida;
  });

  protected readonly grupo = (e: EntradaMenu): GrupoMenu | null => (ehGrupo(e) ? e : null);
  protected readonly item = (e: EntradaMenu): ItemMenu | null => (ehGrupo(e) ? null : e);

  // ---- Menu lateral: recolhível (só ícones) no computador e gaveta sobreposta no celular ----
  private static readonly CHAVE_RECOLHIDO = 'pv_menu_recolhido';
  protected readonly recolhido = signal(App.lerPreferencia());
  protected readonly gavetaAberta = signal(false);
  /** Grupos abertos; o grupo da tela atual abre sozinho. */
  protected readonly abertos = signal<Set<string>>(new Set());

  private static lerPreferencia(): boolean {
    try { return localStorage.getItem(App.CHAVE_RECOLHIDO) === '1'; } catch { return false; }
  }
  protected alternarMenu(): void {
    if (window.matchMedia('(max-width: 1020px)').matches) { this.gavetaAberta.update(v => !v); return; }
    this.recolhido.update(v => !v);
    try { localStorage.setItem(App.CHAVE_RECOLHIDO, this.recolhido() ? '1' : '0'); } catch { /* navegador sem armazenamento */ }
  }
  protected alternarGrupo(g: GrupoMenu): void {
    if (this.recolhido()) { this.recolhido.set(false); this.abertos.set(new Set([g.rotulo])); return; }
    this.abertos.update(s => { const n = new Set(s); if (n.has(g.rotulo)) n.delete(g.rotulo); else n.add(g.rotulo); return n; });
  }
  protected grupoAberto(g: GrupoMenu): boolean { return this.abertos().has(g.rotulo); }

  /** O grupo fica destacado quando a tela aberta é de um dos seus itens. */
  protected grupoAtivo(g: GrupoMenu): boolean {
    const url = this.url().split('?')[0];
    return g.itens.some(i => url === i.rota || url.startsWith(i.rota + '/'));
  }

  /** Telas públicas (login e recuperação de senha) não mostram barra nem rodapé. */
  private readonly url = toSignal(this.router.events.pipe(filter(e => e instanceof NavigationEnd), map(() => this.router.url)), { initialValue: this.router.url });
  protected readonly paginaPublica = computed(() => /^\/(login|recuperar-senha|redefinir-senha)/.test(this.url()));

  protected readonly config = toSignal(this.auth.configPublica().pipe(catchError(() => of<ConfigPublica | null>(null))));
  protected readonly ano = new Date().getFullYear();

  private readonly doc = inject(DOCUMENT);
  private readonly atendimentos = inject(AtendimentoClinicoService);

  /** Avisos ao usuário (ex.: atendimento devolvido pelo professor, RF-21). Atualiza a cada troca de tela. */
  protected readonly notificacoes = toSignal(
    this.router.events.pipe(
      filter(e => e instanceof NavigationEnd), startWith(null),
      switchMap(() => (this.auth.logado() && !this.paginaPublica() ? this.atendimentos.notificacoes().pipe(catchError(() => of([] as Notificacao[]))) : of([] as Notificacao[]))),
    ),
    { initialValue: [] as Notificacao[] },
  );
  private readonly lidas = signal<Set<number>>(new Set());
  protected readonly naoLidas = computed(() => this.notificacoes().filter(n => !n.lida && !this.lidas().has(n.id)).length);
  protected ehLida(n: Notificacao): boolean { return n.lida || this.lidas().has(n.id); }
  protected abrirAviso(n: Notificacao): void {
    if (!this.ehLida(n)) this.atendimentos.marcarLida(n.id).subscribe({ error: () => undefined });
    this.lidas.update(s => new Set(s).add(n.id));
    this.router.navigateByUrl(n.link);
  }
  protected marcarTodas(): void {
    this.atendimentos.marcarTodasLidas().subscribe({ error: () => undefined });
    this.lidas.set(new Set(this.notificacoes().map(n => n.id)));
  }

  /** Clínica em uso na última verificação; serve para detectar a troca pelo seletor do cabeçalho. */
  private clinicaAnterior = this.auth.clinica()?.id;

  /**
   * Trocou de clínica: a mesma tela é aberta de novo, sem o usuário perceber (sem logout, sem login, sem mudar o endereço).
   * Os dados vêm da API já com a nova clínica, e o menu e o perfil se ajustam. Se a tela atual exige um perfil que ele
   * não tem na clínica nova, o guarda da rota o leva ao início.
   */
  private recarregarTela(): void {
    const url = this.router.url;
    this.router.navigateByUrl('/trocando', { skipLocationChange: true }).then(() => this.router.navigateByUrl(url));
  }

  constructor() {
    effect(() => {
      const id = this.auth.clinica()?.id;
      untracked(() => {
        if (this.clinicaAnterior && id && id !== this.clinicaAnterior && !this.paginaPublica()) this.recarregarTela();
        this.clinicaAnterior = id;
      });
    });
    // o conteúdo rola dentro da área central; a cada troca de tela, volta ao topo
    this.router.events.pipe(filter(e => e instanceof NavigationEnd), takeUntilDestroyed())
      .subscribe(() => this.doc.querySelector('.conteudo')?.scrollTo({ top: 0 }));
    // abre o grupo da tela atual e fecha a gaveta do celular a cada navegação
    effect(() => {
      this.url();
      this.gavetaAberta.set(false);
      const ativo = this.itensMenu().find(e => ehGrupo(e) && this.grupoAtivo(e));
      if (ativo) this.abertos.update(s => (s.has(ativo.rotulo) ? s : new Set(s).add(ativo.rotulo)));
    });
  }

  sair(): void {
    this.auth.logout();
    this.router.navigate(['/login']);
  }
}
