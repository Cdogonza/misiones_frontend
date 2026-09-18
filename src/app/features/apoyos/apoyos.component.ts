import { Component, OnInit } from '@angular/core';
import { CommonModule, Location } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { Router } from '@angular/router';
import { AuthService } from '../../core/services/auth.service';
import { ApoyosService } from '../../core/services/apoyos.service';
import { PdfService } from '../../core/services/pdf.service';
import { DataService } from '../../core/services/data.service';
import { Apoyo } from '../../core/models/apoyo.model';
import { UserProfile } from '../../core/models/user.model';
import { Unidad } from '../../core/models/data.model';

@Component({
  selector: 'app-apoyos',
  standalone: true,
  imports: [CommonModule, FormsModule],
  templateUrl: './apoyos.component.html',
  styleUrl: './apoyos.component.scss'
})
export class ApoyosComponent implements OnInit {
  profile: UserProfile = { idusuario: 0, username: '', email: '' };
  apoyos: Apoyo[] = [];
  loading = false;
  searchText = '';
  activeTab: 'PENDIENTES' | 'REALIZADOS' = 'PENDIENTES';

  // Unidades Autocomplete state
  unidades: Unidad[] = [];
  filteredUnidades: Unidad[] = [];
  showUnidadSuggestions = false;

  setActiveTab(tab: 'PENDIENTES' | 'REALIZADOS'): void {
    this.activeTab = tab;
  }

  // Modal state
  showModal = false;
  isEditing = false;
  currentApoyo: Apoyo = this.getEmptyApoyo();

  getEmptyApoyo(): Apoyo {
    return {
      fecha_solicitud: new Date().toISOString().split('T')[0],
      unidad_solicitante: '',
      motivo: '',
      fecha_coordinacion: '',
      realizado: 0,
      detalles: ''
    };
  }

  constructor(
    public auth: AuthService,
    private apoyosService: ApoyosService,
    private pdfService: PdfService,
    private dataService: DataService,
    private router: Router,
    private location: Location
  ) { }

  ngOnInit(): void {
    this.loadProfile();
    this.loadData();
    this.loadUnidades();
  }

  loadUnidades(): void {
    this.dataService.getUnidades().subscribe({
      next: (data) => {
        this.unidades = data || [];
      },
      error: (err) => console.error('Error al cargar unidades:', err)
    });
  }

  onUnidadInput(): void {
    const query = (this.currentApoyo.unidad_solicitante || '').toLowerCase().trim();
    if (!query) {
      this.filteredUnidades = this.unidades.slice(0, 8);
    } else {
      this.filteredUnidades = this.unidades.filter(u => 
        (u.nombre_de_la_unidad && u.nombre_de_la_unidad.toLowerCase().includes(query)) ||
        (u.unidad && u.unidad.toLowerCase().includes(query))
      ).slice(0, 8);
    }
    this.showUnidadSuggestions = this.filteredUnidades.length > 0;
  }

  onUnidadFocus(): void {
    if (this.unidades.length === 0) {
      this.loadUnidades();
    }
    this.onUnidadInput();
  }

  selectUnidad(unidad: Unidad): void {
    this.currentApoyo.unidad_solicitante = unidad.nombre_de_la_unidad || unidad.unidad;
    this.showUnidadSuggestions = false;
  }

  onUnidadBlur(): void {
    setTimeout(() => {
      this.showUnidadSuggestions = false;
    }, 250);
  }

  loadProfile(): void {
    this.auth.getProfile().subscribe({
      next: (data) => this.profile = data,
      error: () => this.router.navigate(['/login'])
    });
  }

  loadData(): void {
    this.loading = true;
    this.apoyosService.getAll().subscribe({
      next: (data) => {
        this.apoyos = data;
        this.loading = false;
      },
      error: (err) => {
        console.error('Error loading apoyos:', err);
        this.loading = false;
      }
    });
  }

  get filteredApoyos(): Apoyo[] {
    const byTab = this.apoyos.filter(a => {
      const isRealizado = !!a.realizado && a.realizado !== 0;
      if (this.activeTab === 'PENDIENTES') {
        return !isRealizado;
      } else {
        return isRealizado;
      }
    });

    if (!this.searchText) return byTab;
    const search = this.searchText.toLowerCase();
    return byTab.filter(a => 
      a.unidad_solicitante.toLowerCase().includes(search) || 
      a.motivo.toLowerCase().includes(search)
    );
  }

  goBack(): void {
    this.location.back();
  }

  goToSelector(): void {
    this.router.navigate(['/selector']);
  }

  logout(): void {
    this.auth.logout();
    this.router.navigate(['/login']);
  }

  onProfileClick(): void {
    this.router.navigate(['/dashboard/profile']);
  }

  onNuevo(): void {
    this.isEditing = false;
    this.currentApoyo = this.getEmptyApoyo();
    this.showModal = true;
  }

  onEdit(apoyo: Apoyo): void {
    this.isEditing = true;
    this.currentApoyo = { ...apoyo };
    
    // Formatear fechas para que sean compatibles con <input type="date">
    if (this.currentApoyo.fecha_solicitud) {
      this.currentApoyo.fecha_solicitud = this.currentApoyo.fecha_solicitud.split('T')[0];
    }
    if (this.currentApoyo.fecha_coordinacion) {
      this.currentApoyo.fecha_coordinacion = this.currentApoyo.fecha_coordinacion.split('T')[0];
    } else {
      this.currentApoyo.fecha_coordinacion = '';
    }
    
    // Asegurar que realizado sea booleano para el input checkbox
    this.currentApoyo.realizado = !!this.currentApoyo.realizado;

    // Asegurar que detalles esté inicializado
    this.currentApoyo.detalles = this.currentApoyo.detalles || '';
    
    this.showModal = true;
  }

  onDelete(id: number): void {
    if (confirm('¿Estás seguro de eliminar este apoyo?')) {
      this.loading = true;
      this.apoyosService.delete(id).subscribe({
        next: () => {
          this.loadData();
        },
        error: (err) => {
          console.error('Error al eliminar:', err);
          this.loading = false;
          alert('Error al eliminar el apoyo');
        }
      });
    }
  }

  saveApoyo(): void {
    if (!this.currentApoyo.fecha_solicitud) {
      alert('La fecha de solicitud es obligatoria');
      return;
    }
    if (!this.currentApoyo.unidad_solicitante) {
      alert('La unidad solicitante es obligatoria');
      return;
    }
    if (!this.currentApoyo.motivo) {
      alert('El motivo es obligatorio');
      return;
    }

    const payload: Apoyo = {
      ...this.currentApoyo,
      // Convertir fecha de coordinacion a null si es vacía
      fecha_coordinacion: this.currentApoyo.fecha_coordinacion || null,
      // Convertir booleano a number/boolean para backend
      realizado: this.currentApoyo.realizado ? 1 : 0
    };

    this.loading = true;
    if (this.isEditing && this.currentApoyo.id_apoyo) {
      this.apoyosService.update(this.currentApoyo.id_apoyo, payload).subscribe({
        next: () => {
          this.loadData();
          this.closeModal();
        },
        error: (err) => {
          console.error('Error al actualizar:', err);
          this.loading = false;
          alert('Error al actualizar el apoyo');
        }
      });
    } else {
      this.apoyosService.create(payload).subscribe({
        next: () => {
          this.loadData();
          this.closeModal();
        },
        error: (err) => {
          console.error('Error al crear:', err);
          this.loading = false;
          alert('Error al crear el apoyo');
        }
      });
    }
  }

  closeModal(): void {
    this.showModal = false;
    this.currentApoyo = this.getEmptyApoyo();
  }

  generateReport(): void {
    const isPending = this.activeTab === 'PENDIENTES';
    const filtered = this.apoyos.filter(a => {
      const isRealizado = !!a.realizado && a.realizado !== 0;
      return isPending ? !isRealizado : isRealizado;
    });

    if (filtered.length === 0) {
      alert(`No hay apoyos ${isPending ? 'pendientes' : 'realizados'} para generar el reporte.`);
      return;
    }
    this.pdfService.generateApoyosReportPDF(filtered, isPending);
  }
}
