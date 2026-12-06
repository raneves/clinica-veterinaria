import { Routes } from '@angular/router';
import { authGuard } from './core/auth.guard';
import { perfilGuard } from './core/perfil.guard';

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
      { path: 'pacientes', title: 'Buscar paciente', loadComponent: () => import('./pages/busca-paciente/busca-paciente.component').then(m => m.BuscaPacienteComponent) },

      { path: 'responsaveis', title: 'Responsáveis', loadComponent: () => import('./pages/responsaveis/responsaveis.component').then(m => m.ResponsaveisComponent) },
      { path: 'responsaveis/novo', title: 'Novo responsável', loadComponent: () => import('./pages/responsaveis/responsavel-form.component').then(m => m.ResponsavelFormComponent) },
      { path: 'responsaveis/:id/editar', title: 'Editar responsável', loadComponent: () => import('./pages/responsaveis/responsavel-form.component').then(m => m.ResponsavelFormComponent) },

      { path: 'animais', title: 'Pacientes', data: { modo: 'gestao' }, loadComponent: () => import('./pages/pacientes/pacientes.component').then(m => m.PacientesComponent) },
      { path: 'animais/novo', title: 'Novo paciente', loadComponent: () => import('./pages/pacientes/paciente-form.component').then(m => m.PacienteFormComponent) },
      { path: 'animais/:id/editar', title: 'Editar paciente', loadComponent: () => import('./pages/pacientes/paciente-form.component').then(m => m.PacienteFormComponent) },

      { path: 'responsavel-tecnico', title: 'Responsável técnico', canActivate: [perfilGuard('rt', 'admin', 'coord')], loadComponent: () => import('./pages/responsavel-tecnico/responsavel-tecnico.component').then(m => m.ResponsavelTecnicoComponent) },

      { path: 'usuarios', title: 'Usuários', canActivate: [perfilGuard('admin')], loadComponent: () => import('./pages/usuarios/usuarios.component').then(m => m.UsuariosComponent) },
      { path: 'usuarios/novo', title: 'Novo usuário', canActivate: [perfilGuard('admin')], loadComponent: () => import('./pages/usuarios/usuario-form.component').then(m => m.UsuarioFormComponent) },
      { path: 'usuarios/:id/editar', title: 'Editar usuário', canActivate: [perfilGuard('admin')], loadComponent: () => import('./pages/usuarios/usuario-form.component').then(m => m.UsuarioFormComponent) },

      { path: 'ficha-animal', pathMatch: 'full', title: 'Ficha do animal', data: { modo: 'ficha' }, loadComponent: () => import('./pages/pacientes/pacientes.component').then(m => m.PacientesComponent) },
      { path: 'ficha-animal/:id', title: 'Ficha do animal', loadComponent: () => import('./pages/ficha-animal/ficha-animal.component').then(m => m.FichaAnimalComponent) },
    ],
  },
  // Rotas ainda não implementadas (atendimentos, revisão...) caem na página inicial.
  { path: '**', redirectTo: 'inicio' },
];
