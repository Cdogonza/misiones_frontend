import { Injectable } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { Observable } from 'rxjs';
import { environment } from '../../../environments/environment';
import { Apoyo } from '../models/apoyo.model';

@Injectable({
  providedIn: 'root'
})
export class ApoyosService {
  private apiUrl = `${environment.apiUrl}/api/apoyos`;

  constructor(private http: HttpClient) { }

  getAll(): Observable<Apoyo[]> {
    return this.http.get<Apoyo[]>(this.apiUrl);
  }

  getById(id: number): Observable<Apoyo> {
    return this.http.get<Apoyo>(`${this.apiUrl}/${id}`);
  }

  create(data: Apoyo): Observable<any> {
    return this.http.post(this.apiUrl, data);
  }

  update(id: number, data: Apoyo): Observable<any> {
    return this.http.put(`${this.apiUrl}/${id}`, data);
  }

  delete(id: number): Observable<any> {
    return this.http.delete(`${this.apiUrl}/${id}`);
  }
}
