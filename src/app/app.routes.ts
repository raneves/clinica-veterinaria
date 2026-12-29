import { Routes } from '@angular/router';
import { authGuard } from './core/guards/auth.guard';
import { perfilGuard } from './core/guards/perfil.guard';
import { perfisDe } from './core/auth/acesso';
import { revisarProximoGuard } from './core/guards/atendimento.guards';

export const routes: Routes = [
  { path: '', pathMatch: 'full', redirectTo: 'login' },
  { path: 'login', title: 'Entrar', loadComponent: () => import('./pages/login/login.component').then(m => m.LoginComponent) },
  { path: 'recuperar-senha', title: 'Recuperar senha', loadComponent: () => import('./pages/recuperar-senha/recuperar-senha.component').then(m => m.RecuperarSenhaComponent) },
  { path: 'redefinir-senha', title: 'Definir nova senha', loadComponent: () => import('./pages/redefinir-senha/redefinir-senha.component').then(m => m.RedefinirSenhaComponent) },
  {
    path: '',
    canActivate: [authGuard],
    children: [
      { path: 'inicio', title: 'Início', loadComponent: () => import('./pages/inicio/inicio.component').then(m => m.InicioComponent) },
      { path: 'pacientes', title: 'Buscar paciente', canActivate: [perfilGuard(...perfisDe('/pacientes'))], loadComponent: () => import('./pages/busca-paciente/busca-paciente.component').then(m => m.BuscaPacienteComponent) },

      { path: 'responsaveis', title: 'Responsáveis', canActivate: [perfilGuard(...perfisDe('/responsaveis'))], loadComponent: () => import('./pages/responsaveis/responsaveis.component').then(m => m.ResponsaveisComponent) },
      { path: 'responsaveis/novo', title: 'Novo responsável', canActivate: [perfilGuard(...perfisDe('/responsaveis'))], loadComponent: () => import('./pages/responsaveis/responsavel-form/responsavel-form.component').then(m => m.ResponsavelFormComponent) },
      { path: 'responsaveis/:id/editar', title: 'Editar responsável', canActivate: [perfilGuard(...perfisDe('/responsaveis'))], loadComponent: () => import('./pages/responsaveis/responsavel-form/responsavel-form.component').then(m => m.ResponsavelFormComponent) },

      { path: 'animais', title: 'Pacientes', data: { modo: 'gestao' }, canActivate: [perfilGuard(...perfisDe('/animais'))], loadComponent: () => import('./pages/pacientes/pacientes.component').then(m => m.PacientesComponent) },
      { path: 'animais/novo', title: 'Novo paciente', canActivate: [perfilGuard(...perfisDe('/animais'))], loadComponent: () => import('./pages/pacientes/paciente-form/paciente-form.component').then(m => m.PacienteFormComponent) },
      { path: 'animais/:id/editar', title: 'Editar paciente', canActivate: [perfilGuard(...perfisDe('/animais'))], loadComponent: () => import('./pages/pacientes/paciente-form/paciente-form.component').then(m => m.PacienteFormComponent) },

      { path: 'responsavel-tecnico', title: 'Responsável técnico', canActivate: [perfilGuard(...perfisDe('/responsavel-tecnico'))], loadComponent: () => import('./pages/responsavel-tecnico/responsavel-tecnico.component').then(m => m.ResponsavelTecnicoComponent) },

      { path: 'usuarios', title: 'Usuários', canActivate: [perfilGuard(...perfisDe('/usuarios'))], loadComponent: () => import('./pages/usuarios/usuarios.component').then(m => m.UsuariosComponent) },
      { path: 'usuarios/novo', title: 'Novo usuário', canActivate: [perfilGuard(...perfisDe('/usuarios'))], loadComponent: () => import('./pages/usuarios/usuario-form/usuario-form.component').then(m => m.UsuarioFormComponent) },
      { path: 'usuarios/:id/editar', title: 'Editar usuário', canActivate: [perfilGuard(...perfisDe('/usuarios'))], loadComponent: () => import('./pages/usuarios/usuario-form/usuario-form.component').then(m => m.UsuarioFormComponent) },

      // Administração: catálogo de medicamentos (RF-17), clínicas (RF-41), listas e faixas (RF-42)
      { path: 'medicamentos', title: 'Catálogo de medicamentos', canActivate: [perfilGuard(...perfisDe('/medicamentos'))], loadComponent: () => import('./pages/medicamentos/medicamentos.component').then(m => m.MedicamentosComponent) },
      { path: 'clinicas', title: 'Clínicas', canActivate: [perfilGuard(...perfisDe('/clinicas'))], loadComponent: () => import('./pages/clinicas/clinicas.component').then(m => m.ClinicasComponent) },
      { path: 'agenda', title: 'Agenda', canActivate: [perfilGuard(...perfisDe('/agenda'))], loadComponent: () => import('./pages/agenda/agenda.component').then(m => m.AgendaComponent) },
      { path: 'pesquisa', title: 'Pesquisa e relatos', canActivate: [perfilGuard(...perfisDe('/pesquisa'))], loadComponent: () => import('./pages/pesquisa/pesquisa.component').then(m => m.PesquisaComponent) },
      { path: 'auditoria', title: 'Auditoria', canActivate: [perfilGuard(...perfisDe('/auditoria'))], loadComponent: () => import('./pages/auditoria/auditoria.component').then(m => m.AuditoriaComponent) },
      { path: 'avisos', title: 'Avisos e agenda', canActivate: [perfilGuard(...perfisDe('/avisos'))], loadComponent: () => import('./pages/avisos/avisos.component').then(m => m.AvisosComponent) },
      { path: 'listas', title: 'Listas e faixas', canActivate: [perfilGuard(...perfisDe('/listas'))], loadComponent: () => import('./pages/listas/listas.component').then(m => m.ListasComponent) },

      // Rota vazia usada na troca de clínica para recarregar a tela atual (ver App.recarregarTela).
      { path: 'trocando', children: [] },
      { path: 'minha-conta', title: 'Minha conta', loadComponent: () => import('./pages/minha-conta/minha-conta.component').then(m => m.MinhaContaComponent) },

      // Atendimentos. `novo` vem antes de `:numero` para não ser lido como número de atendimento.
      { path: 'atendimentos', pathMatch: 'full', title: 'Atendimentos', data: { modo: 'todos' }, canActivate: [perfilGuard(...perfisDe('/atendimentos'))], loadComponent: () => import('./pages/atendimentos/atendimentos.component').then(m => m.AtendimentosComponent) },
      { path: 'atendimentos/novo', title: 'Abrir atendimento', data: { modo: 'atendimento' }, canActivate: [perfilGuard(...perfisDe('/atendimentos/novo'))], loadComponent: () => import('./pages/pacientes/pacientes.component').then(m => m.PacientesComponent) },
      { path: 'atendimentos/:numero', title: 'Atendimento', canActivate: [perfilGuard(...perfisDe('/ficha-animal'))], loadComponent: () => import('./pages/atendimento/atendimento.component').then(m => m.AtendimentoComponent) },
      { path: 'receituarios/:id', title: 'Receituário', canActivate: [perfilGuard(...perfisDe('/receituarios'))], loadComponent: () => import('./pages/atendimento/receituario/receituario.component').then(m => m.ReceituarioComponent) },
      { path: 'meus-atendimentos', title: 'Meus atendimentos', data: { modo: 'meus' }, canActivate: [perfilGuard(...perfisDe('/ficha-animal'))], loadComponent: () => import('./pages/atendimentos/atendimentos.component').then(m => m.AtendimentosComponent) },
      { path: 'revisao', pathMatch: 'full', title: 'Fila de revisão', data: { modo: 'revisao' }, canActivate: [perfilGuard(...perfisDe('/revisao'))], loadComponent: () => import('./pages/atendimentos/atendimentos.component').then(m => m.AtendimentosComponent) },
      { path: 'revisao/proximo', title: 'Revisar próximo', canActivate: [perfilGuard(...perfisDe('/revisao')), revisarProximoGuard], children: [] },
      { path: 'retornos', title: 'Retornos', canActivate: [perfilGuard(...perfisDe('/retornos'))], loadComponent: () => import('./pages/retornos/retornos.component').then(m => m.RetornosComponent) },
      // Relatórios (RF-32 a RF-38): a API confere de novo o perfil e as clínicas do usuário
      { path: 'portfolio', title: 'Portfólio', canActivate: [perfilGuard(...perfisDe('/portfolio'))], loadComponent: () => import('./pages/portfolio/portfolio.component').then(m => m.PortfolioComponent) },
      { path: 'indicadores', title: 'Indicadores', canActivate: [perfilGuard(...perfisDe('/indicadores'))], loadComponent: () => import('./pages/indicadores/indicadores.component').then(m => m.IndicadoresComponent) },
      { path: 'gestao-docente', title: 'Gestão docente', canActivate: [perfilGuard(...perfisDe('/gestao-docente'))], loadComponent: () => import('./pages/gestao-docente/gestao-docente.component').then(m => m.GestaoDocenteComponent) },
      { path: 'administracao/unificar', title: 'Pedir unificação', canActivate: [perfilGuard(...perfisDe('/administracao/unificar'))], loadComponent: () => import('./pages/unificar-cadastro/unificar-cadastro.component').then(m => m.UnificarCadastroComponent) },

      { path: 'ficha-animal', pathMatch: 'full', title: 'Ficha do animal', data: { modo: 'ficha' }, canActivate: [perfilGuard(...perfisDe('/ficha-animal'))], loadComponent: () => import('./pages/pacientes/pacientes.component').then(m => m.PacientesComponent) },
      { path: 'ficha-animal/:id', title: 'Ficha do animal', canActivate: [perfilGuard(...perfisDe('/ficha-animal'))], loadComponent: () => import('./pages/ficha-animal/ficha-animal.component').then(m => m.FichaAnimalComponent) },
    ],
  },
  // Endereço desconhecido volta para a página inicial.
  { path: '**', redirectTo: 'inicio' },
];
