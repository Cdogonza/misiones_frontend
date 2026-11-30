import { Injectable } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { Observable } from 'rxjs';
import { environment } from '../../../environments/environment';
import { ApoyoEquipo } from '../models/apoyo-equipo.model';

@Injectable({
  providedIn: 'root'
})
export class ApoyosEquiposService {
  private apiUrl = `${environment.apiUrl}/api/apoyos-equipos`;

  constructor(private http: HttpClient) { }

  getAll(): Observable<ApoyoEquipo[]> {
    return this.http.get<ApoyoEquipo[]>(this.apiUrl);
  }

  getById(id: number): Observable<ApoyoEquipo> {
    return this.http.get<ApoyoEquipo>(`${this.apiUrl}/${id}`);
  }

  create(data: ApoyoEquipo): Observable<any> {
    return this.http.post(this.apiUrl, data);
  }

  update(id: number, data: ApoyoEquipo): Observable<any> {
    return this.http.put(`${this.apiUrl}/${id}`, data);
  }

  delete(id: number): Observable<any> {
    return this.http.delete(`${this.apiUrl}/${id}`);
  }
}
