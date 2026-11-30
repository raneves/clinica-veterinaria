import { HttpClient } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { Observable } from 'rxjs';
import { environment } from '../../../environments/environment';
import { NovoResponsavelTecnico, ResponsavelTecnico, UsuarioResumo } from '../models/clinica.models';
import { CrudService } from './crud.service';

/** Responsável técnico da clínica e sua ART (RF-40 v1.1). Um RT vigente por clínica; o histórico não se apaga. */
@Injectable({ providedIn: 'root' })
export class ResponsavelTecnicoService extends CrudService<ResponsavelTecnico, NovoResponsavelTecnico> {
  protected readonly recurso = 'responsaveisTecnicos';
  private readonly cliente = inject(HttpClient);

  /** Usuários sem senha; `comCrmv` devolve só médicos-veterinários com CRMV ativo (candidatos a RT). */
  usuarios(comCrmv = false): Observable<UsuarioResumo[]> {
    return this.cliente.get<UsuarioResumo[]>(`${environment.apiUrl}/usuarios`, { params: comCrmv ? { comCrmv: true } : {} });
  }
}
