import { Injectable } from '@angular/core';
import { Atendimento, Exame, NovaPrescricao, NovaVacina, NovoAtendimento, NovoExame, Prescricao, Vacina } from '../models/clinica.models';
import { CrudService } from './crud.service';

@Injectable({ providedIn: 'root' })
export class AtendimentoService extends CrudService<Atendimento, NovoAtendimento> { protected readonly recurso = 'atendimentos'; }
@Injectable({ providedIn: 'root' })
export class PrescricaoService extends CrudService<Prescricao, NovaPrescricao> { protected readonly recurso = 'prescricoes'; }
@Injectable({ providedIn: 'root' })
export class ExameService extends CrudService<Exame, NovoExame> { protected readonly recurso = 'exames'; }
@Injectable({ providedIn: 'root' })
export class VacinaService extends CrudService<Vacina, NovaVacina> { protected readonly recurso = 'vacinas'; }
