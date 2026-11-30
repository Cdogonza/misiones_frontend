import { Component, OnInit, HostListener } from '@angular/core';
import { CommonModule, Location } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { Router } from '@angular/router';
import { AuthService } from '../../core/services/auth.service';
import { ApoyosService } from '../../core/services/apoyos.service';
import { ApoyosEquiposService } from '../../core/services/apoyos-equipos.service';
import { PdfService } from '../../core/services/pdf.service';
import { DataService } from '../../core/services/data.service';
import { Apoyo } from '../../core/models/apoyo.model';
import { ApoyoEquipo, DetalleApoyoEquipo, EstadoApoyoEquipo } from '../../core/models/apoyo-equipo.model';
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
  
  // Conmutador principal: Apoyos Generales vs Apoyos Equipos
  tipoSeccion: 'GENERAL' | 'EQUIPOS' = 'GENERAL';

  // Apoyos Generales State
  apoyos: Apoyo[] = [];
  
  // Apoyos Equipos State
  apoyosEquipos: ApoyoEquipo[] = [];

  loading = false;
  searchText = '';
  activeTab: 'PENDIENTES' | 'REALIZADOS' = 'PENDIENTES';

  // Unidades Autocomplete state
  unidades: Unidad[] = [];
  filteredUnidades: Unidad[] = [];
  showUnidadSuggestions = false;

  // Modal State - Apoyos Generales
  showModal = false;
  isEditing = false;
  currentApoyo: Apoyo = this.getEmptyApoyo();

  // Modal State - Apoyos Equipos
  showModalEquipo = false;
  isEditingEquipo = false;
  currentApoyoEquipo: ApoyoEquipo = this.getEmptyApoyoEquipo();

  // Modal Devolución Novedad State
  showNovedadModal = false;
  novedadTexto = '';
  pendingEquipoDevuelto: ApoyoEquipo | null = null;

  constructor(
    public auth: AuthService,
    private apoyosService: ApoyosService,
    private apoyosEquiposService: ApoyosEquiposService,
    private pdfService: PdfService,
    private dataService: DataService,
    private router: Router,
    private location: Location
  ) { }

  ngOnInit(): void {
    this.loadProfile();
    this.loadData();
    this.loadDataEquipos();
    this.loadUnidades();
  }

  setTipoSeccion(tipo: 'GENERAL' | 'EQUIPOS'): void {
    this.tipoSeccion = tipo;
    this.searchText = '';
  }

  setActiveTab(tab: 'PENDIENTES' | 'REALIZADOS'): void {
    this.activeTab = tab;
  }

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

  getEmptyApoyoEquipo(): ApoyoEquipo {
    const today = new Date().toISOString().split('T')[0];
    return {
      unidad: '',
      fecha_inicio: today,
      fecha_fin: today,
      estado: 'pendiente',
      observacion: '',
      items: [
        { equipo: '', cantidad: 1, descripcion: '' }
      ]
    };
  }

  addItemEquipo(): void {
    if (!this.currentApoyoEquipo.items) {
      this.currentApoyoEquipo.items = [];
    }
    this.currentApoyoEquipo.items.push({ equipo: '', cantidad: 1, descripcion: '' });
  }

  removeItemEquipo(index: number): void {
    if (this.currentApoyoEquipo.items && this.currentApoyoEquipo.items.length > 1) {
      this.currentApoyoEquipo.items.splice(index, 1);
    } else {
      alert('Debe incluir al menos un equipo en la solicitud');
    }
  }

  loadUnidades(): void {
    this.dataService.getUnidades().subscribe({
      next: (data) => {
        this.unidades = data || [];
      },
      error: (err) => console.error('Error al cargar unidades:', err)
    });
  }

  // --- Autocomplete para Apoyos Generales ---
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

  // --- Autocomplete para Apoyos Equipos ---
  onUnidadEquipoInput(): void {
    const query = (this.currentApoyoEquipo.unidad || '').toLowerCase().trim();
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

  onUnidadEquipoFocus(): void {
    if (this.unidades.length === 0) {
      this.loadUnidades();
    }
    this.onUnidadEquipoInput();
  }

  selectUnidadEquipo(unidad: Unidad): void {
    this.currentApoyoEquipo.unidad = unidad.nombre_de_la_unidad || unidad.unidad;
    this.showUnidadSuggestions = false;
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

  loadDataEquipos(): void {
    this.loading = true;
    this.apoyosEquiposService.getAll().subscribe({
      next: (data) => {
        this.apoyosEquipos = data;
        this.loading = false;
      },
      error: (err) => {
        console.error('Error loading apoyos equipos:', err);
        this.loading = false;
      }
    });
  }

  refreshAllData(): void {
    this.loadData();
    this.loadDataEquipos();
  }

  // Getters para filtrado
  get filteredApoyos(): Apoyo[] {
    const byTab = this.apoyos.filter(a => {
      const isRealizado = !!a.realizado && a.realizado !== 0;
      return this.activeTab === 'PENDIENTES' ? !isRealizado : isRealizado;
    });

    if (!this.searchText) return byTab;
    const search = this.searchText.toLowerCase();
    return byTab.filter(a => 
      (a.unidad_solicitante && a.unidad_solicitante.toLowerCase().includes(search)) || 
      (a.motivo && a.motivo.toLowerCase().includes(search))
    );
  }

  get filteredApoyosEquipos(): ApoyoEquipo[] {
    const byTab = this.apoyosEquipos.filter(ae => {
      const isDevuelto = ae.estado === 'devuelto';
      return this.activeTab === 'PENDIENTES' ? !isDevuelto : isDevuelto;
    });

    if (!this.searchText) return byTab;
    const search = this.searchText.toLowerCase();
    return byTab.filter(ae => 
      (ae.unidad && ae.unidad.toLowerCase().includes(search)) || 
      (ae.observacion && ae.observacion.toLowerCase().includes(search)) ||
      (ae.items && ae.items.some(i => 
        (i.equipo && i.equipo.toLowerCase().includes(search)) ||
        (i.descripcion && i.descripcion.toLowerCase().includes(search))
      ))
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

  // --- LÓGICA DE APOYOS GENERALES ---
  onNuevo(): void {
    this.isEditing = false;
    this.currentApoyo = this.getEmptyApoyo();
    this.showModal = true;
  }

  onEdit(apoyo: Apoyo): void {
    this.isEditing = true;
    this.currentApoyo = { ...apoyo };
    
    if (this.currentApoyo.fecha_solicitud) {
      this.currentApoyo.fecha_solicitud = this.currentApoyo.fecha_solicitud.split('T')[0];
    }
    if (this.currentApoyo.fecha_coordinacion) {
      this.currentApoyo.fecha_coordinacion = this.currentApoyo.fecha_coordinacion.split('T')[0];
    } else {
      this.currentApoyo.fecha_coordinacion = '';
    }
    
    this.currentApoyo.realizado = !!this.currentApoyo.realizado;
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
      fecha_coordinacion: this.currentApoyo.fecha_coordinacion || null,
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

  // --- LÓGICA DE APOYOS EQUIPOS ---
  onNuevoEquipo(): void {
    this.isEditingEquipo = false;
    this.currentApoyoEquipo = this.getEmptyApoyoEquipo();
    this.showModalEquipo = true;
  }

  onEditEquipo(item: ApoyoEquipo): void {
    this.isEditingEquipo = true;
    this.currentApoyoEquipo = JSON.parse(JSON.stringify(item));

    if (this.currentApoyoEquipo.fecha_inicio) {
      this.currentApoyoEquipo.fecha_inicio = this.currentApoyoEquipo.fecha_inicio.split('T')[0];
    }
    if (this.currentApoyoEquipo.fecha_fin) {
      this.currentApoyoEquipo.fecha_fin = this.currentApoyoEquipo.fecha_fin.split('T')[0];
    }
    this.currentApoyoEquipo.observacion = this.currentApoyoEquipo.observacion || '';

    // Si viene de una versión simple sin array de items, convertirlo
    if (!this.currentApoyoEquipo.items || this.currentApoyoEquipo.items.length === 0) {
      this.currentApoyoEquipo.items = [
        { 
          equipo: (item as any).equipo || '', 
          cantidad: (item as any).cantidad || 1, 
          descripcion: (item as any).descripcion || '' 
        }
      ];
    }

    this.showModalEquipo = true;
  }

  onDeleteEquipo(id: number): void {
    if (confirm('¿Estás seguro de eliminar este apoyo de equipo?')) {
      this.loading = true;
      this.apoyosEquiposService.delete(id).subscribe({
        next: () => {
          this.loadDataEquipos();
        },
        error: (err) => {
          console.error('Error al eliminar apoyo de equipo:', err);
          this.loading = false;
          alert('Error al eliminar el apoyo de equipo');
        }
      });
    }
  }

  showCambiarEstadoModal = false;
  targetEquipoEstado: ApoyoEquipo | null = null;

  abrirModalCambiarEstado(item: ApoyoEquipo): void {
    this.targetEquipoEstado = item;
    this.showCambiarEstadoModal = true;
  }

  cerrarModalCambiarEstado(): void {
    this.showCambiarEstadoModal = false;
    this.targetEquipoEstado = null;
  }

  seleccionarNuevoEstado(newEstado: EstadoApoyoEquipo): void {
    if (!this.targetEquipoEstado) return;
    const item = this.targetEquipoEstado;
    this.cerrarModalCambiarEstado();

    if (item.estado === newEstado) return;

    if (newEstado === 'devuelto') {
      this.solicitarNovedadDevolucion(item);
    } else {
      const updated = { ...item, estado: newEstado };
      this.updateApoyoEquipoDirectly(updated);
    }
  }

  solicitarNovedadDevolucion(item: ApoyoEquipo): void {
    this.pendingEquipoDevuelto = item;
    this.novedadTexto = '';
    this.showNovedadModal = true;
  }

  cancelarDevolucionModal(): void {
    this.showNovedadModal = false;
    this.pendingEquipoDevuelto = null;
    this.novedadTexto = '';
  }

  confirmarDevolucionModal(): void {
    if (!this.pendingEquipoDevuelto || !this.pendingEquipoDevuelto.id_apoyo_equipo) return;

    let obsFinal = (this.pendingEquipoDevuelto.observacion || '').trim();
    if (this.novedadTexto.trim()) {
      const fecha = new Date().toLocaleDateString();
      const novedadFormateada = `[Devolución ${fecha}]: ${this.novedadTexto.trim()}`;
      obsFinal = obsFinal ? `${obsFinal} | ${novedadFormateada}` : novedadFormateada;
    }

    const updated: ApoyoEquipo = {
      ...this.pendingEquipoDevuelto,
      estado: 'devuelto',
      observacion: obsFinal
    };

    this.updateApoyoEquipoDirectly(updated, () => {
      this.cancelarDevolucionModal();
    });
  }

  updateApoyoEquipoDirectly(item: ApoyoEquipo, callback?: () => void): void {
    if (!item.id_apoyo_equipo) return;
    this.loading = true;
    this.apoyosEquiposService.update(item.id_apoyo_equipo, item).subscribe({
      next: () => {
        this.loadDataEquipos();
        if (callback) callback();
      },
      error: (err) => {
        console.error('Error actualizando apoyo equipo:', err);
        this.loading = false;
        alert('Error al actualizar el estado del equipo');
      }
    });
  }

  saveApoyoEquipo(): void {
    if (!this.currentApoyoEquipo.unidad) {
      alert('La unidad es obligatoria');
      return;
    }
    if (!this.currentApoyoEquipo.fecha_inicio || !this.currentApoyoEquipo.fecha_fin) {
      alert('Las fechas de inicio y fin son obligatorias');
      return;
    }
    if (!this.currentApoyoEquipo.items || this.currentApoyoEquipo.items.length === 0) {
      alert('Debe agregar al menos un equipo a la solicitud');
      return;
    }

    for (let i = 0; i < this.currentApoyoEquipo.items.length; i++) {
      const it = this.currentApoyoEquipo.items[i];
      if (!it.equipo || !it.equipo.trim()) {
        alert(`El nombre del equipo #${i + 1} es obligatorio`);
        return;
      }
      if (!it.cantidad || it.cantidad <= 0) {
        alert(`La cantidad del equipo #${i + 1} debe ser mayor a 0`);
        return;
      }
    }

    // Si el estado seleccionado es devuelto en el formulario y se está editando o creando
    if (this.currentApoyoEquipo.estado === 'devuelto' && !this.showNovedadModal) {
      const promptNovedad = prompt('Indique si hubo alguna novedad con la devolución del equipo (opcional):');
      if (promptNovedad !== null && promptNovedad.trim()) {
        const fecha = new Date().toLocaleDateString();
        const nov = `[Devolución ${fecha}]: ${promptNovedad.trim()}`;
        this.currentApoyoEquipo.observacion = this.currentApoyoEquipo.observacion 
          ? `${this.currentApoyoEquipo.observacion} | ${nov}` 
          : nov;
      }
    }

    this.loading = true;
    if (this.isEditingEquipo && this.currentApoyoEquipo.id_apoyo_equipo) {
      this.apoyosEquiposService.update(this.currentApoyoEquipo.id_apoyo_equipo, this.currentApoyoEquipo).subscribe({
        next: () => {
          this.loadDataEquipos();
          this.closeModalEquipo();
        },
        error: (err) => {
          console.error('Error al actualizar apoyo equipo:', err);
          this.loading = false;
          alert('Error al actualizar el apoyo de equipo');
        }
      });
    } else {
      this.apoyosEquiposService.create(this.currentApoyoEquipo).subscribe({
        next: () => {
          this.loadDataEquipos();
          this.closeModalEquipo();
        },
        error: (err) => {
          console.error('Error al crear apoyo equipo:', err);
          this.loading = false;
          alert('Error al crear el apoyo de equipo');
        }
      });
    }
  }

  closeModalEquipo(): void {
    this.showModalEquipo = false;
    this.currentApoyoEquipo = this.getEmptyApoyoEquipo();
  }

  // --- REPORTES PDF ---
  generateReport(): void {
    const isPending = this.activeTab === 'PENDIENTES';

    if (this.tipoSeccion === 'GENERAL') {
      const filtered = this.apoyos.filter(a => {
        const isRealizado = !!a.realizado && a.realizado !== 0;
        return isPending ? !isRealizado : isRealizado;
      });

      if (filtered.length === 0) {
        alert(`No hay apoyos técnicos ${isPending ? 'pendientes' : 'realizados'} para generar el reporte.`);
        return;
      }
      this.pdfService.generateApoyosReportPDF(filtered, isPending);
    } else {
      const filtered = this.apoyosEquipos.filter(ae => {
        const isDevuelto = ae.estado === 'devuelto';
        return isPending ? !isDevuelto : isDevuelto;
      });

      if (filtered.length === 0) {
        alert(`No hay apoyos de equipos ${isPending ? 'pendientes' : 'devueltos'} para generar el reporte.`);
        return;
      }
      this.pdfService.generateApoyosEquiposReportPDF(filtered, isPending);
    }
  }
}
