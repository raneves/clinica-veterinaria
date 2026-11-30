import { Injectable, inject } from '@angular/core';
import { Observable, map, of, switchMap } from 'rxjs';
import { NovoResponsavel, Responsavel } from '../models/clinica.models';
import { ResponsavelExistente } from '../models/paciente.models';
import { AnimalService } from './animal.service';
import { CrudService } from './crud.service';

@Injectable({ providedIn: 'root' })
export class ResponsavelService extends CrudService<Responsavel, NovoResponsavel> {
  protected readonly recurso = 'responsaveis';
  private readonly animais = inject(AnimalService);

  /** CPF já cadastrado em outro responsável (RF-01 v1.1: CPF é único). */
  buscarPorCpf(cpf: string, ignorarId?: number): Observable<{ id: number; nome: string } | null> {
    return this.listar({ filtros: { cpf } }).pipe(
      map(p => p.itens.find(r => r.id !== ignorarId) ?? null),
      map(r => (r ? { id: r.id, nome: r.nome } : null)),
    );
  }

  /** Possível duplicidade pelo telefone (RF-03): devolve o responsável já cadastrado com seus pacientes. Telefone só com dígitos. */
  buscarPorTelefone(telefone: string, ignorarId?: number): Observable<ResponsavelExistente | null> {
    return this.listar({ filtros: { telefone } }).pipe(
      map(p => p.itens.find(r => r.id !== ignorarId)),
      switchMap(r => {
        if (!r) return of(null);
        return this.animais.listar({ filtros: { responsavelId: r.id } }).pipe(
          map((p): ResponsavelExistente => ({ id: r.id, nome: r.nome, telefone: r.telefone, cpf: r.cpf, municipio: `${r.municipio}/${r.uf}`, animais: p.itens.map(a => a.nome) })),
        );
      }),
    );
  }
}
