import { Injectable } from '@angular/core';
import jsPDF from 'jspdf';
import autoTable from 'jspdf-autotable';

@Injectable({
  providedIn: 'root'
})
export class PdfService {

  constructor() { }

  private addInstitutionalHeader(doc: jsPDF, title: string): number {
    const pageWidth = doc.internal.pageSize.width;
    
    // Logo Central (Suponiendo que logo_boleta.png está en assets/img/)
    try {
      doc.addImage('assets/img/logo_boleta.png', 'PNG', (pageWidth / 2) - 15, 10, 30, 30);
    } catch (e) {
      // Si falla, intentamos con logo.png que sabemos que existe en public/
      try {
        doc.addImage('logo.png', 'PNG', (pageWidth / 2) - 15, 10, 30, 30);
      } catch (e2) {
        console.warn('No se pudo cargar el logo institucional');
      }
    }

    doc.setFontSize(16);
    doc.setTextColor(26, 58, 143);
    doc.setFont('helvetica', 'bold');
    doc.text(title, pageWidth / 2, 50, { align: 'center' });
    
    doc.setFont('helvetica', 'normal');
    return 55; // Posición Y para continuar el contenido
  }

  private formatDate(date: any): string {
    if (!date || date === '1000-01-01' || date === 'N/A') return 'N/A';
    
    try {
      const d = new Date(date);
      if (isNaN(d.getTime())) return date;
      
      const day = d.getUTCDate().toString().padStart(2, '0');
      const month = (d.getUTCMonth() + 1).toString().padStart(2, '0');
      const year = d.getUTCFullYear();
      
      return `${year}-${month}-${day}`;
    } catch (e) {
      return date;
    }
  }

  generateReceiptPDF(pedido: any, items: any[], unidades: any[], type: 'entrega' | 'recepcion' = 'entrega'): void {
    const doc = new jsPDF();
    const dateStr = this.formatDate(pedido.created_at || new Date());
    
    // Buscar nombre de unidad destino
    const nombreDestino = pedido.unidad_destino_nombre || 
                         unidades.find(u => u.codigo_unidad === pedido.codigo_unidad_destino)?.nombre_de_la_unidad || 
                         'N/A';

    // Configuración según tipo
    const title = type === 'entrega' ? 'RECIBO DE ENTREGA DE MATERIAL' : 'RECIBO DE RECEPCIÓN DE MATERIAL';
    const giverName = type === 'entrega' ? 'Bn. Com. Nro 2' : nombreDestino;
    const receiverName = type === 'entrega' ? nombreDestino : 'Bn. Com. Nro 2';
    const observations = type === 'entrega' ? pedido.observaciones : (pedido.observaciones_devolucion || 'Sin observaciones de recepción');

    // Header Institucional
    const startY = this.addInstitutionalHeader(doc, title);
    
    doc.setFontSize(9);
    doc.setTextColor(100);
    doc.text(`Fecha: ${dateStr}`, 190, 10, { align: 'right' });
    doc.text(`Nro. Pedido: #${pedido.idpedido}`, 190, 15, { align: 'right' });

    // Información del Préstamo
    doc.setFontSize(11);
    doc.setTextColor(0);
    doc.text('INFORMACIÓN GENERAL', 15, startY + 5);
    doc.line(15, startY + 7, 195, startY + 7);

    doc.setFont('helvetica', 'bold');
    doc.text('Unidad que Entrega:', 15, startY + 15);
    doc.setFont('helvetica', 'normal');
    doc.text(giverName, 60, startY + 15);

    doc.setFont('helvetica', 'bold');
    doc.text('Unidad que Recibe:', 15, startY + 22);
    doc.setFont('helvetica', 'normal');
    doc.text(receiverName, 60, startY + 22);

    doc.setFont('helvetica', 'bold');
    doc.text('Período de Préstamo:', 15, startY + 29);
    doc.setFont('helvetica', 'normal');
    const fInit = this.formatDate(pedido.fecha_inicio || pedido.fechaInicio);
    const fEnd = this.formatDate(pedido.fecha_fin || pedido.fechaFin);
    doc.text(`Desde ${fInit} hasta ${fEnd}`, 60, startY + 29);

    // Tabla de Elementos
    const tableData = (items || []).map(item => [
      item.cantidad,
      item.componente || item.nombre,
      item.serie || '-',
      item.equipo || 'N/A'
    ]);

    autoTable(doc, {
      startY: startY + 40,
      head: [['Cantidad', 'Componente / Material', 'Serie', 'Equipo / Origen']],
      body: tableData,
      theme: 'grid',
      headStyles: { fillColor: [26, 58, 143], textColor: [255, 255, 255], fontStyle: 'bold' },
      styles: { fontSize: 9, cellPadding: 4 },
      margin: { top: 20, bottom: 25, left: 15, right: 15 },
      pageBreak: 'auto'
    });

    const pageHeight = doc.internal.pageSize.height;
    let currentY = (doc as any).lastAutoTable.finalY + 10;

    // Observaciones
    if (observations) {
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(10);
      const obsTitle = type === 'entrega' ? 'Observaciones de Entrega:' : 'Observaciones de Recepción:';
      const splitObs = doc.splitTextToSize(observations, 180);
      const obsBlockHeight = 8 + (splitObs.length * 5);

      // Si no entran las observaciones antes del margen inferior, crear nueva página
      if (currentY + obsBlockHeight > pageHeight - 20) {
        doc.addPage();
        currentY = 25;
      }

      doc.setFont('helvetica', 'bold');
      doc.setFontSize(10);
      doc.setTextColor(0);
      doc.text(obsTitle, 15, currentY);

      doc.setFont('helvetica', 'normal');
      doc.setFontSize(9);
      doc.text(splitObs, 15, currentY + 6);

      currentY += obsBlockHeight + 5;
    }

    // Firmas: Salen ÚNICAMENTE en la última página
    // Si no queda espacio suficiente (al menos 40mm) para las firmas, crear nueva página
    if (currentY + 40 > pageHeight - 15) {
      doc.addPage();
      currentY = 25;
    }

    const signaturesY = Math.max(currentY + 15, pageHeight - 40);

    doc.setFontSize(10);
    doc.setTextColor(0);
    doc.setFont('helvetica', 'normal');

    doc.line(30, signaturesY, 80, signaturesY);
    doc.text('Firma Entrega', 55, signaturesY + 5, { align: 'center' });
    doc.text(giverName, 55, signaturesY + 10, { align: 'center' });

    doc.line(130, signaturesY, 180, signaturesY);
    doc.text('Firma Recepción', 155, signaturesY + 5, { align: 'center' });
    doc.text(receiverName, 155, signaturesY + 10, { align: 'center' });

    // Numeración de páginas en el pie
    const totalPages = doc.getNumberOfPages();
    for (let i = 1; i <= totalPages; i++) {
      doc.setPage(i);
      doc.setFontSize(8);
      doc.setTextColor(130);
      doc.setFont('helvetica', 'normal');
      doc.text(`Página ${i} de ${totalPages}`, doc.internal.pageSize.width / 2, pageHeight - 8, { align: 'center' });
    }

    // Guardar
    const fileName = type === 'entrega' ? `Boleta_Entrega_${pedido.idpedido}.pdf` : `Boleta_Recepcion_${pedido.idpedido}.pdf`;
    doc.save(fileName);
  }

  exportUnidadAgrupada(agrupada: any): void {
    const doc = new jsPDF();
    const unidad = agrupada.unidad;
    const equipos = agrupada.equipos || [];

    const startY = this.addInstitutionalHeader(doc, 'PARTE DE EQUIPO');

    doc.setFontSize(14);
    doc.setTextColor(0);
    doc.text(unidad.nombre_de_la_unidad || 'Sin Nombre', 105, startY + 5, { align: 'center' });

    doc.setFontSize(10);
    doc.setTextColor(100);
    doc.text(`Fecha de Reporte: ${new Date().toLocaleDateString()}`, 190, 10, { align: 'right' });

    let currentY = startY + 15;

    equipos.forEach((eq: any, index: number) => {
      // Verificar si necesitamos nueva página
      if (currentY > 250) {
        doc.addPage();
        currentY = 20;
      }

      doc.setFontSize(11);
      doc.setTextColor(26, 58, 143);
      doc.setFont('helvetica', 'bold');
      doc.text(`EQUIPO: ${eq.equipo || 'N/A'}`, 15, currentY);
      
      const tableData = (eq.componentes || []).map((c: any) => [
        c.componente,
        c.serie || '-',
        c.total || '-',
        c.estado || '-',
        c.lugar || '-'
      ]);

      autoTable(doc, {
        startY: currentY + 5,
        head: [['Componente', 'Serie', 'Cant.', 'Estado', 'Ubicación']],
        body: tableData,
        theme: 'grid',
        headStyles: { fillColor: [70, 70, 70], textColor: [255, 255, 255] },
        styles: { fontSize: 8 },
        margin: { left: 15, right: 15 }
      });

      currentY = (doc as any).lastAutoTable.finalY + 15;
    });

    const fileName = `Informe_${(unidad.nombre_de_la_unidad || 'Unidad').replace(/\s+/g, '_')}.pdf`;
    doc.save(fileName);
  }

  generateMantenimientoBoletaPDF(records: any[]): void {
    if (!records || records.length === 0) return;

    const doc = new jsPDF();
    const firstRecord = records[0];
    const dateStr = this.formatDate(firstRecord.fecha_entrada || new Date());
    
    const procedencia = firstRecord.procedencia || 'N/A';
    const entrega = firstRecord.entrega || '____________________';
    const boletaId = firstRecord.id_boleta || 'N/A';
    
    // Header Institucional
    const startY = this.addInstitutionalHeader(doc, 'BOLETA DE INGRESO A MANTENIMIENTO');
    
    doc.setFontSize(10);
    doc.setTextColor(100);
    doc.text(`Fecha: ${dateStr}`, 190, 10, { align: 'right' });
    doc.text(`Nro. Boleta: ${String(boletaId)}`, 190, 15, { align: 'right' });

    // Información General
    doc.setFontSize(11);
    doc.setTextColor(0);
    doc.text('INFORMACIÓN DE INGRESO', 15, startY + 5);
    doc.line(15, startY + 7, 195, startY + 7);

    doc.setFont('helvetica', 'bold');
    doc.text('Procedencia (Unidad):', 15, startY + 15);
    doc.setFont('helvetica', 'normal');
    doc.text(String(procedencia), 60, startY + 15);

    doc.setFont('helvetica', 'bold');
    doc.text('Entregado por:', 15, startY + 22);
    doc.setFont('helvetica', 'normal');
    doc.text(String(firstRecord.entrega || 'N/A'), 60, startY + 22);

    doc.setFont('helvetica', 'bold');
    doc.text('Tel. de Contacto:', 15, startY + 29);
    doc.setFont('helvetica', 'normal');
    doc.text(String(firstRecord.tel_contacto || 'N/A'), 60, startY + 29);

    if (firstRecord.correo_electronico) {
      doc.setFont('helvetica', 'bold');
      doc.text('Correo:', 115, startY + 29);
      doc.setFont('helvetica', 'normal');
      doc.text(String(firstRecord.correo_electronico), 135, startY + 29);
    }

    // Tabla de Equipos
    const tableData = records.map(item => [
      item.id_mantenimiento || 'N/A',
      (item.cantidad && item.cantidad > 1) ? `${item.equipo || 'N/A'} (x${item.cantidad})` : (item.equipo || 'N/A'),
      item.marca || '-',
      item.nro_serie || '-',
      item.desc_inicial || '-'
    ]);

    autoTable(doc, {
      startY: startY + 40,
      head: [['ID', 'Equipo', 'Marca', 'Nro. Serie', 'Observaciones']],
      body: tableData,
      theme: 'grid',
      headStyles: { fillColor: [26, 58, 143], textColor: [255, 255, 255] },
      styles: { fontSize: 9, cellPadding: 4 },
      columnStyles: {
        0: { cellWidth: 15, halign: 'center' }
      }
    });

    // Firmas
    const pageHeight = doc.internal.pageSize.height;
    const finalY = (doc as any).lastAutoTable.finalY + 30;
    const signaturesY = Math.max(finalY, pageHeight - 50);

    doc.setFontSize(10);
    doc.line(30, signaturesY, 80, signaturesY);
    doc.text('Firma Quien Entrega', 55, signaturesY + 5, { align: 'center' });
    // doc.text(entrega, 55, signaturesY + 10, { align: 'center' }); // Se quita el nombre personal

    doc.line(130, signaturesY, 180, signaturesY);
    doc.text('Firma Quien Recibe', 155, signaturesY + 5, { align: 'center' });
    // Se deja en blanco para que se complete a mano
    
    // Guardar
    const fileName = `Boleta_Mantenimiento_${dateStr.replace(/\//g, '-')}.pdf`;
    doc.save(fileName);
  }

  generateMantenimientoDevolucionPDF(records: any[], originalBoletaId: string): void {
    if (!records || records.length === 0) return;

    const doc = new jsPDF();
    const firstRecord = records[0];
    const dateStr = this.formatDate(new Date());
    
    const procedencia = firstRecord.procedencia || 'N/A';
    // Para devolución, invierto: quien lo recibió originalmente o el mantenedor ahora es el que entrega
    const recibe = firstRecord.recibe || '____________________'; 
    const entregaMantenimiento = firstRecord.tecnico || 'Mantenimiento';
    
    // Header Institucional
    const startY = this.addInstitutionalHeader(doc, 'BOLETA DE DEVOLUCIÓN DE MANTENIMIENTO');
    
    doc.setFontSize(10);
    doc.setTextColor(100);
    doc.text(`Fecha Devolución: ${dateStr}`, 190, 10, { align: 'right' });
    doc.text(`Boleta Ingreso Orig.: ${originalBoletaId}`, 190, 15, { align: 'right' });

    // Información General
    doc.setFontSize(11);
    doc.setTextColor(0);
    doc.text('INFORMACIÓN DE DEVOLUCIÓN', 15, startY + 5);
    doc.line(15, startY + 7, 195, startY + 7);

    doc.setFont('helvetica', 'bold');
    doc.text('Procedencia:', 15, startY + 15);
    doc.text('Devuelto a:', 15, startY + 22);
    
    doc.setFont('helvetica', 'normal');
    doc.text(procedencia, 60, startY + 15);
    doc.text(recibe, 60, startY + 22);

    // Tabla de Equipos
    const tableData = records.map(item => [
      item.id_mantenimiento || 'N/A',
      this.formatDate(item.fecha_entrada),
      item.equipo || 'N/A',
      item.marca || '-',
      item.nro_serie || '-',
      item.desc_final || 'Devuelto al usuario',
      this.formatDate(item.fecha_final)
    ]);

    autoTable(doc, {
      startY: 65,
      head: [['ID', 'Ingreso', 'Equipo', 'Marca', 'Nro. Serie', 'Observaciones', 'Fin']],
      body: tableData,
      theme: 'grid',
      headStyles: { fillColor: [26, 58, 143], textColor: [255, 255, 255] }, // Verde para devolución
      styles: { fontSize: 8, cellPadding: 3 },
      columnStyles: {
        0: { cellWidth: 12, halign: 'center' },
        1: { cellWidth: 18, halign: 'center' },
        6: { cellWidth: 18, halign: 'center' }
      }
    });

    // Firmas
    const pageHeight = doc.internal.pageSize.height;
    const finalY = (doc as any).lastAutoTable.finalY + 30;
    const signaturesY = Math.max(finalY, pageHeight - 50);

    doc.setFontSize(10);
    doc.line(30, signaturesY, 80, signaturesY);
    doc.text('Firma Quien Entrega (Mantenimiento)', 55, signaturesY + 5, { align: 'center' });
    // doc.text(entregaMantenimiento, 55, signaturesY + 10, { align: 'center' }); // Se quita el nombre personal

    doc.line(130, signaturesY, 180, signaturesY);
    doc.text('Firma Quien Recibe (Usuario)', 155, signaturesY + 5, { align: 'center' });
    // doc.text(recibe, 155, signaturesY + 10, { align: 'center' }); // Se quita el nombre personal
    
    // Guardar
    const fileName = `Boleta_Devolucion_${originalBoletaId.replace(/\//g, '-')}.pdf`;
    doc.save(fileName);
  }

  private formatMultiCurrencyTotal(items: any[]): string {
    let uyu = 0;
    let usd = 0;
    if (Array.isArray(items)) {
      for (const item of items) {
        const subtotal = ((item.cantidad || 1) * (item.costo_unitario || 0));
        if (item.moneda === 'U$S') {
          usd += subtotal;
        } else {
          uyu += subtotal;
        }
      }
    }
    const parts: string[] = [];
    if (uyu > 0 || usd === 0) {
      parts.push(`$U ${uyu.toLocaleString()}`);
    }
    if (usd > 0) {
      parts.push(`U$S ${usd.toLocaleString()}`);
    }
    return parts.join(' | ');
  }

  generatePresupuestoPDF(mantenimiento: any, items: any[], tecnico: string): void {
    const doc = new jsPDF();
    const dateStr = new Date().toLocaleDateString();
    
    // Header Institucional
    const startY = this.addInstitutionalHeader(doc, 'PRESUPUESTO TÉCNICO DE REPARACIÓN');
    
    doc.setFontSize(10);
    doc.setTextColor(100);
    doc.text(`Fecha: ${dateStr}`, 190, 10, { align: 'right' });
    doc.text(`ID Mantenimiento: #${mantenimiento.id_mantenimiento}`, 190, 15, { align: 'right' });

    // Información del Equipo
    doc.setFontSize(11);
    doc.setTextColor(0);
    doc.text('INFORMACIÓN DEL EQUIPO', 15, startY + 5);
    doc.line(15, startY + 7, 195, startY + 7);

    doc.setFont('helvetica', 'bold');
    doc.text('Equipo:', 15, startY + 15);
    doc.text('Marca/Modelo:', 15, startY + 22);
    doc.text('Nro. Serie:', 15, startY + 29);

    doc.text('Unidad:', 105, startY + 15);
    if (mantenimiento.id_boleta) {
      doc.text('Nro. Boleta:', 105, startY + 22);
    }
    doc.text('Técnico:', 105, startY + 29);
    
    doc.setFont('helvetica', 'normal');
    const eqNombre = (mantenimiento.cantidad && mantenimiento.cantidad > 1) 
      ? `${mantenimiento.equipo || 'N/A'} (x${mantenimiento.cantidad})`
      : (mantenimiento.equipo || 'N/A');
    doc.text(eqNombre, 50, startY + 15);
    doc.text(mantenimiento.marca || '-', 50, startY + 22);
    doc.text(mantenimiento.nro_serie || '-', 50, startY + 29);

    doc.text(mantenimiento.procedencia || 'N/A', 130, startY + 15);
    if (mantenimiento.id_boleta) {
      doc.text(mantenimiento.id_boleta, 130, startY + 22);
    }
    doc.text(tecnico || 'N/A', 130, startY + 29);

    // Trabajo a Realizar / Detalles del Diagnóstico
    const repairTitleY = startY + 38;
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(11);
    doc.text('DIAGNÓSTICO TÉCNICO / REPARACIÓN PROPUESTA', 15, repairTitleY);
    doc.line(15, repairTitleY + 2, 195, repairTitleY + 2);

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(10);
    
    let repairText = '';
    if (mantenimiento.desc_inicial) {
      repairText += `Falla Reportada: ${mantenimiento.desc_inicial}\n`;
    }
    if (mantenimiento.desc_final) {
      repairText += `Trabajo a Realizar: ${mantenimiento.desc_final}`;
    }
    if (!repairText) {
      repairText = 'Sin descripción detallada del trabajo.';
    }

    const splitDesc = doc.splitTextToSize(repairText, 180);
    doc.text(splitDesc, 15, repairTitleY + 8);

    const descHeight = splitDesc.length * 5;
    const tableStartY = repairTitleY + 12 + descHeight;

    // Tabla de Repuestos
    const tableData = items.map(item => {
      const mon = item.moneda || '$U';
      return [
        item.nombre,
        item.descripcion || '-',
        item.cantidad || 1,
        `${mon} ${item.costo_unitario?.toLocaleString()}`,
        `${mon} ${((item.cantidad || 1) * (item.costo_unitario || 0)).toLocaleString()}`
      ];
    });

    const totalStr = this.formatMultiCurrencyTotal(items);

    autoTable(doc, {
      startY: tableStartY,
      head: [['Repuesto', 'Descripción', 'Cant.', 'Precio Unit.', 'Subtotal']],
      body: tableData,
      theme: 'grid',
      headStyles: { fillColor: [26, 58, 143], textColor: [255, 255, 255] },
      styles: { fontSize: 9, cellPadding: 4 },
      columnStyles: {
        2: { halign: 'center' },
        3: { halign: 'right' },
        4: { halign: 'right' }
      }
    });

    const finalY = (doc as any).lastAutoTable.finalY + 10;
    
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(12);
    doc.text(`TOTAL PRESUPUESTO: ${totalStr}`, 195, finalY, { align: 'right' });

    // Firmas
    const pageHeight = doc.internal.pageSize.height;
    doc.setFontSize(10);
    doc.line(75, pageHeight - 40, 135, pageHeight - 40);
    doc.text('Firma Responsable Técnico', 105, pageHeight - 35, { align: 'center' });
    doc.text(tecnico, 105, pageHeight - 30, { align: 'center' });

    const fileName = `Presupuesto_Mantenimiento_${mantenimiento.id_mantenimiento}.pdf`;
    doc.save(fileName);
  }

  generateInformeTecnicoPDF(mantenimientoInput: any | any[], repuestos: any[], tecnico: string): void {
    const doc = new jsPDF();
    const dateStr = new Date().toLocaleDateString();
    
    // Normalizar a un array para simplificar la lógica
    const records = Array.isArray(mantenimientoInput) ? mantenimientoInput : [mantenimientoInput];
    const firstRecord = records[0];
    
    // Header Institucional
    const startY = this.addInstitutionalHeader(doc, 'INFORME TÉCNICO DE MANTENIMIENTO');
    
    doc.setFontSize(10);
    doc.setTextColor(100);
    doc.text(`Fecha Emisión: ${dateStr}`, 190, 10, { align: 'right' });
    if (records.length === 1) {
      doc.text(`ID Mantenimiento: #${firstRecord.id_mantenimiento}`, 190, 15, { align: 'right' });
    } else {
      doc.text(`Cantidad de equipos: ${records.length}`, 190, 15, { align: 'right' });
    }
    if (firstRecord.id_boleta) {
      doc.text(`Nro. Boleta: ${firstRecord.id_boleta}`, 190, 20, { align: 'right' });
    }

    // Sección 1: Información del o los Equipos y Registro de Ingreso
    doc.setFontSize(11);
    doc.setTextColor(0);
    doc.setFont('helvetica', 'bold');
    doc.text('1. INFORMACIÓN DE EQUIPOS Y REGISTRO DE INGRESO', 15, startY + 5);
    doc.line(15, startY + 7, 195, startY + 7);

    let currentY = startY + 12;

    if (records.length === 1) {
      // Formato para un solo equipo
      doc.setFont('helvetica', 'bold');
      doc.text('Equipo:', 15, currentY + 3);
      doc.text('Marca / Modelo:', 15, currentY + 10);
      doc.text('Nro. Serie:', 15, currentY + 17);
      doc.text('Procedencia:', 15, currentY + 24);

      doc.text('Fecha Ingreso:', 110, currentY + 3);
      doc.text('Entregado por:', 110, currentY + 10);
      doc.text('Recibido por:', 110, currentY + 17);
      doc.text('Tel. Contacto:', 110, currentY + 29);

      doc.setFont('helvetica', 'normal');
      doc.text(String(firstRecord.equipo || 'N/A'), 50, currentY + 3);
      doc.text(String(firstRecord.marca || '-'), 50, currentY + 10);
      doc.text(String(firstRecord.nro_serie || '-'), 50, currentY + 17);
      doc.text(String(firstRecord.procedencia || '-'), 50, currentY + 24);

      doc.text(this.formatDate(firstRecord.fecha_entrada), 145, currentY + 3);
      doc.text(String(firstRecord.entrega || '-'), 145, currentY + 10);
      doc.text(String(firstRecord.recibe || '-'), 145, currentY + 17);
      doc.text(String(firstRecord.tel_contacto || '-'), 145, currentY + 29);

      currentY += 32;
    } else {
      // Formato para múltiples equipos: Misma estructura de grid pero con datos comunes de ingreso
      doc.setFont('helvetica', 'bold');
      doc.text('Procedencia:', 15, currentY + 3);
      doc.text('Tel. Contacto:', 15, currentY + 10);

      doc.text('Fecha Ingreso:', 110, currentY + 6);
      doc.text('Entregado por:', 110, currentY + 12);
      doc.text('Recibido por:', 110, currentY + 19);

      doc.setFont('helvetica', 'normal');
      doc.text(String(firstRecord.procedencia || '-'), 50, currentY + 3);
      doc.text(String(firstRecord.tel_contacto || '-'), 50, currentY + 10);

      doc.text(this.formatDate(firstRecord.fecha_entrada), 145, currentY + 6);
      doc.text(String(firstRecord.entrega || '-'), 145, currentY + 12);
      doc.text(String(firstRecord.recibe || '-'), 145, currentY + 19);

      const tableEquipos = records.map(item => [
        `#${item.id_mantenimiento}`,
        item.equipo || 'N/A',
        item.marca || '-',
        item.nro_serie || '-',
        item.desc_inicial || 'Sin descripción'
      ]);

      autoTable(doc, {
        startY: currentY + 25,
        head: [['ID', 'Equipo', 'Marca', 'Nro. Serie', 'Falla Inicial']],
        body: tableEquipos,
        theme: 'grid',
        headStyles: { fillColor: [50, 70, 100], textColor: [255, 255, 255] },
        styles: { fontSize: 8.5, cellPadding: 2 }
      });

      currentY = (doc as any).lastAutoTable.finalY + 8;
    }

    // Falla Reportada (si es un solo equipo)
    if (records.length === 1) {
      doc.setFont('helvetica', 'bold');
      doc.text('Falla Reportada al Ingreso:', 15, currentY);
      doc.setFont('helvetica', 'normal');
      const descInicial = firstRecord.desc_inicial || 'Sin descripción al ingreso.';
      const splitDescInicial = doc.splitTextToSize(descInicial, 180);
      doc.text(splitDescInicial, 15, currentY + 6);
      currentY += 6 + (splitDescInicial.length * 5) + 8;
    }

    // Presupuesto / Repuestos (en caso de tener uno o varios)
    if (repuestos && repuestos.length > 0) {
      doc.setFont('helvetica', 'bold');
      doc.text('2. DETALLE DE PRESUPUESTO Y REPUESTOS UTILIZADOS', 15, currentY);
      doc.line(15, currentY + 2, 195, currentY + 2);

      const tableData = repuestos.map(item => {
        const mon = item.moneda || '$U';
        return [
          item.nombre,
          item.descripcion || '-',
          item.cantidad || 1,
          `${mon} ${item.costo_unitario?.toLocaleString()}`,
          `${mon} ${((item.cantidad || 1) * (item.costo_unitario || 0)).toLocaleString()}`
        ];
      });

      const totalStr = this.formatMultiCurrencyTotal(repuestos);

      autoTable(doc, {
        startY: currentY + 5,
        head: [['Repuesto', 'Descripción', 'Cant.', 'Precio Unit.', 'Subtotal']],
        body: tableData,
        theme: 'grid',
        headStyles: { fillColor: [26, 58, 143], textColor: [255, 255, 255] },
        styles: { fontSize: 9, cellPadding: 3 },
        columnStyles: {
          2: { halign: 'center' },
          3: { halign: 'right' },
          4: { halign: 'right' }
        }
      });

      currentY = (doc as any).lastAutoTable.finalY + 8;
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(10);
      doc.text(`Total Presupuestado: ${totalStr}`, 195, currentY, { align: 'right' });
      currentY += 12;
    } else {
      const presupuestosList = records
        .map(r => r.presupuesto)
        .filter(p => p && p !== 'S/D');
        
      if (presupuestosList.length > 0) {
        doc.setFont('helvetica', 'bold');
        doc.text('2. INFORMACIÓN DE PRESUPUESTO', 15, currentY);
        doc.line(15, currentY + 2, 195, currentY + 2);

        doc.setFont('helvetica', 'normal');
        doc.text(`Presupuesto estimado: ${presupuestosList.join(', ')}`, 15, currentY + 10);
        currentY += 20;
      }
    }

    // Informe Técnico / Trabajo Realizado
    if (currentY > 230) {
      doc.addPage();
      currentY = 20;
    }

    doc.setFontSize(11);
    doc.setFont('helvetica', 'bold');
    doc.text('3. INFORME TÉCNICO Y OBSERVACIONES FINALES', 15, currentY);
    doc.line(15, currentY + 2, 195, currentY + 2);

    doc.text('Técnico Responsable:', 15, currentY + 10);
    doc.text('Estado Final del Trabajo:', 110, currentY + 10);

    doc.setFont('helvetica', 'normal');
    doc.text(tecnico || firstRecord.tecnico || 'Sin asignar', 60, currentY + 10);
    
    const estadosUnificados = Array.from(new Set(records.map(r => r.estado))).join(', ');
    doc.text(estadosUnificados, 160, currentY + 10);

    doc.setFont('helvetica', 'bold');
    doc.text('Detalle de Intervención / Observaciones:', 15, currentY + 18);
    doc.setFont('helvetica', 'normal');
    const descFinal = firstRecord.desc_final || 'No se ingresaron observaciones finales.';
    const splitDescFinal = doc.splitTextToSize(descFinal, 180);
    doc.text(splitDescFinal, 15, currentY + 24);

    currentY += 24 + (splitDescFinal.length * 5) + 15;

    // Firmas
    const pageHeight = doc.internal.pageSize.height;
    const signaturesY = Math.max(currentY, pageHeight - 45);

    if (signaturesY > pageHeight - 20) {
      doc.addPage();
      const finalSigsY = pageHeight - 45;
      doc.setFontSize(10);
      doc.line(75, finalSigsY, 135, finalSigsY);
      doc.text('Firma Responsable Técnico', 105, finalSigsY + 5, { align: 'center' });
      doc.text(tecnico || firstRecord.tecnico || 'Técnico', 105, finalSigsY + 10, { align: 'center' });
    } else {
      doc.setFontSize(10);
      doc.line(75, signaturesY, 135, signaturesY);
      doc.text('Firma Responsable Técnico', 105, signaturesY + 5, { align: 'center' });
      doc.text(tecnico || firstRecord.tecnico || 'Técnico', 105, signaturesY + 10, { align: 'center' });
    }

    const fileSuffix = records.length === 1 ? firstRecord.id_mantenimiento : `Unificado_${firstRecord.id_boleta}`;
    const fileName = `Informe_Tecnico_${fileSuffix}.pdf`;
    doc.save(fileName);
  }

  generateLoanedByUnitPDF(groupedData: any[]): void {
    const doc = new jsPDF();
    const startY = this.addInstitutionalHeader(doc, 'REPORTE DE EQUIPOS PRESTADOS POR UNIDAD');
    
    doc.setFontSize(10);
    doc.setTextColor(100);
    doc.text(`Fecha de Emisión: ${new Date().toLocaleDateString()}`, 190, 10, { align: 'right' });
    
    let currentY = startY + 10;
    
    if (!groupedData || groupedData.length === 0) {
      doc.setFontSize(12);
      doc.setTextColor(150, 50, 50);
      doc.setFont('helvetica', 'bold');
      doc.text('No hay equipos prestados registrados actualmente.', 15, currentY);
      doc.save('Reporte_Prestamos_Por_Unidad.pdf');
      return;
    }
    
    groupedData.forEach((group: any) => {
      // Verificar espacio en página actual (si queda muy abajo, nueva página)
      if (currentY > 220) {
        doc.addPage();
        currentY = 20;
      }
      
      doc.setFontSize(12);
      doc.setTextColor(26, 58, 143);
      doc.setFont('helvetica', 'bold');
      doc.text(`UNIDAD: ${group.unidadNombre}`, 15, currentY);
      doc.line(15, currentY + 2, 195, currentY + 2);
      
      const tableData = group.items.map((item: any) => [
        item.cantidad,
        item.componente,
        item.serie || '-',
        this.formatDate(item.fecha_fin)
      ]);
      
      autoTable(doc, {
        startY: currentY + 5,
        head: [['Cant.', 'Componente / Material', 'Nro. Serie', 'Fecha Límite Dev.']],
        body: tableData,
        theme: 'grid',
        headStyles: { fillColor: [26, 58, 143], textColor: [255, 255, 255] },
        styles: { fontSize: 9, cellPadding: 4 },
        margin: { left: 15, right: 15 }
      });
      
      currentY = (doc as any).lastAutoTable.finalY + 15;
    });
    
    doc.save('Reporte_Prestamos_Por_Unidad.pdf');
  }

  generateLoanedByEquipmentPDF(aggregatedData: any[]): void {
    const doc = new jsPDF();
    const startY = this.addInstitutionalHeader(doc, 'REPORTE CONSOLIDADO DE EQUIPOS PRESTADOS');
    
    doc.setFontSize(10);
    doc.setTextColor(100);
    doc.text(`Fecha de Emisión: ${new Date().toLocaleDateString()}`, 190, 10, { align: 'right' });
    
    let currentY = startY + 10;
    
    if (!aggregatedData || aggregatedData.length === 0) {
      doc.setFontSize(12);
      doc.setTextColor(150, 50, 50);
      doc.setFont('helvetica', 'bold');
      doc.text('No hay equipos prestados registrados actualmente.', 15, currentY);
      doc.save('Reporte_Consolidado_Prestamos.pdf');
      return;
    }
    
    const tableData = aggregatedData.map((item: any) => {
      const distStr = item.distribucion
        .map((d: any) => `• ${d.unidadNombre}: ${d.cantidad} ud(s). hasta ${this.formatDate(d.fecha_fin)}`)
        .join('\n');
      return [
        item.componente,
        item.cantidadTotal,
        distStr
      ];
    });
    
    autoTable(doc, {
      startY: currentY,
      head: [['Equipo / Componente', 'Cant. Total Prestada', 'Distribución por Unidad (Detalle)']],
      body: tableData,
      theme: 'grid',
      headStyles: { fillColor: [26, 58, 143], textColor: [255, 255, 255] },
      styles: { fontSize: 9, cellPadding: 4, valign: 'middle' },
      columnStyles: {
        0: { cellWidth: 50 },
        1: { cellWidth: 35, halign: 'center' },
        2: { cellWidth: 95 }
      },
      margin: { left: 15, right: 15 }
    });
    
    doc.save('Reporte_Consolidado_Prestamos.pdf');
  }

  generateRoomEquipmentsByUnitPDF(salaName: string, groupedData: any[]): void {
    const doc = new jsPDF();
    const title = `REPORTE DE EQUIPOS - ${salaName.toUpperCase()}`;
    const startY = this.addInstitutionalHeader(doc, title);
    
    doc.setFontSize(10);
    doc.setTextColor(100);
    doc.text(`Fecha de Emisión: ${new Date().toLocaleDateString()}`, 190, 10, { align: 'right' });
    
    let currentY = startY + 10;
    
    if (!groupedData || groupedData.length === 0) {
      doc.setFontSize(12);
      doc.setTextColor(150, 50, 50);
      doc.setFont('helvetica', 'bold');
      doc.text('No hay equipos registrados en la sala actualmente.', 15, currentY);
      doc.save(`Reporte_Equipos_${salaName.replace(/\s+/g, '_')}.pdf`);
      return;
    }
    
    groupedData.forEach((group: any) => {
      // Verificar espacio en página actual
      if (currentY > 210) {
        doc.addPage();
        currentY = 20;
      }
      
      doc.setFontSize(12);
      doc.setTextColor(26, 58, 143);
      doc.setFont('helvetica', 'bold');
      doc.text(`UNIDAD DE PROCEDENCIA: ${group.procedencia.toUpperCase()}`, 15, currentY);
      doc.line(15, currentY + 2, 195, currentY + 2);
      
      const tableData = group.equipos.map((eq: any) => [
        `#${eq.id_mantenimiento}`,
        eq.equipo,
        eq.marca || '-',
        eq.nro_serie || '-',
        eq.desc_inicial || '-',
        eq.estado
      ]);
      
      autoTable(doc, {
        startY: currentY + 5,
        head: [['ID', 'Equipo', 'Marca', 'Nro. Serie', 'Falla Inicial', 'Estado']],
        body: tableData,
        theme: 'grid',
        headStyles: { fillColor: [26, 58, 143], textColor: [255, 255, 255] },
        styles: { fontSize: 8.5, cellPadding: 3 },
        columnStyles: {
          0: { cellWidth: 15, halign: 'center' },
          1: { cellWidth: 35 },
          2: { cellWidth: 25 },
          3: { cellWidth: 25 },
          4: { cellWidth: 65 },
          5: { cellWidth: 20, halign: 'center' }
        },
        margin: { left: 15, right: 15 }
      });
      
      currentY = (doc as any).lastAutoTable.finalY + 15;
    });
    
    doc.save(`Reporte_Equipos_${salaName.replace(/\s+/g, '_')}.pdf`);
  }

  generateApoyosReportPDF(apoyos: any[], isPending = false): void {
    const doc = new jsPDF();
    const dateStr = this.formatDate(new Date());
    
    // Header institucional
    const title = isPending ? 'REPORTE DE APOYOS PENDIENTES' : 'REPORTE DE APOYOS REALIZADOS';
    let currentY = this.addInstitutionalHeader(doc, title);
    
    doc.setFontSize(9);
    doc.setTextColor(100);
    doc.text(`Fecha de Emisión: ${dateStr}`, 190, 10, { align: 'right' });

    // 1. Agrupar apoyos por Unidad Solicitante
    const countsByUnit: { [key: string]: number } = {};
    apoyos.forEach(a => {
      const unit = a.unidad_solicitante || 'Sin Especificar';
      countsByUnit[unit] = (countsByUnit[unit] || 0) + 1;
    });

    // Convertir a array para la tabla
    const summaryData = Object.keys(countsByUnit).map(unit => [
      unit,
      countsByUnit[unit]
    ]);

    // Título de Sección Resumen
    doc.setFontSize(12);
    doc.setTextColor(26, 58, 143);
    doc.setFont('helvetica', 'bold');
    doc.text('RESUMEN DE APOYOS POR UNIDAD', 15, currentY + 5);
    doc.line(15, currentY + 7, 195, currentY + 7);

    // Tabla de Resumen
    autoTable(doc, {
      startY: currentY + 10,
      head: [['Unidad Solicitante', 'Cantidad de Apoyos']],
      body: summaryData,
      theme: 'grid',
      headStyles: { fillColor: [26, 58, 143], textColor: [255, 255, 255] },
      styles: { fontSize: 9, cellPadding: 4 },
      columnStyles: {
        0: { cellWidth: 120 },
        1: { cellWidth: 60, halign: 'center' }
      }
    });

    currentY = (doc as any).lastAutoTable.finalY + 15;

    // Título de Sección Detalles
    doc.setFontSize(12);
    doc.setTextColor(26, 58, 143);
    doc.setFont('helvetica', 'bold');
    const detailsTitle = isPending ? 'DETALLE DE SOLICITUDES PENDIENTES' : 'DETALLE DE SOLICITUDES COMPLETADAS';
    doc.text(detailsTitle, 15, currentY);
    doc.line(15, currentY + 2, 195, currentY + 2);

    // Detalle de los apoyos
    const detailData = apoyos.map(a => {
      const row = [
        `#${a.id_apoyo}`,
        a.unidad_solicitante,
        this.formatDate(a.fecha_solicitud),
        a.fecha_coordinacion && a.fecha_coordinacion !== '1000-01-01' ? this.formatDate(a.fecha_coordinacion) : 'N/A',
        a.motivo
      ];
      if (!isPending) {
        row.push(a.detalles);
      }
      return row;
    });

    const headers = isPending 
      ? ['ID', 'Unidad Solicitante', 'F. Solicitud', 'F. Coordinación', 'Motivo']
      : ['ID', 'Unidad Solicitante', 'F. Solicitud', 'F. Coordinación', 'Motivo', 'Detalles'];

    const colStyles: any = isPending ? {
      0: { cellWidth: 15, halign: 'center' },
      1: { cellWidth: 40 },
      2: { cellWidth: 30, halign: 'center' },
      3: { cellWidth: 30, halign: 'center' },
      4: { cellWidth: 65 }
    } : {
      0: { cellWidth: 12, halign: 'center' },
      1: { cellWidth: 30 },
      2: { cellWidth: 22, halign: 'center' },
      3: { cellWidth: 22, halign: 'center' },
      4: { cellWidth: 47 },
      5: { cellWidth: 47 }
    };

    autoTable(doc, {
      startY: currentY + 6,
      head: [headers],
      body: detailData,
      theme: 'grid',
      headStyles: { fillColor: [26, 58, 143], textColor: [255, 255, 255] },
      styles: { fontSize: 8.5, cellPadding: 3 },
      columnStyles: colStyles
    });

    const fileName = isPending ? 'Reporte_Apoyos_Pendientes.pdf' : 'Reporte_Apoyos_Realizados.pdf';
    doc.save(fileName);
  }

  generateApoyosEquiposReportPDF(apoyosEquipos: any[], isPending = false): void {
    const doc = new jsPDF();
    const dateStr = this.formatDate(new Date());
    
    const title = isPending ? 'REPORTE DE APOYOS EQUIPOS PENDIENTES' : 'REPORTE DE APOYOS EQUIPOS DEVUELTOS';
    let currentY = this.addInstitutionalHeader(doc, title);
    
    doc.setFontSize(9);
    doc.setTextColor(100);
    doc.text(`Fecha de Emisión: ${dateStr}`, 190, 10, { align: 'right' });

    const countsByUnit: { [key: string]: number } = {};
    apoyosEquipos.forEach(a => {
      const unit = a.unidad || 'Sin Especificar';
      countsByUnit[unit] = (countsByUnit[unit] || 0) + 1;
    });

    const summaryData = Object.keys(countsByUnit).map(unit => [
      unit,
      countsByUnit[unit]
    ]);

    doc.setFontSize(12);
    doc.setTextColor(26, 58, 143);
    doc.setFont('helvetica', 'bold');
    doc.text('RESUMEN DE APOYOS EQUIPOS POR UNIDAD', 15, currentY + 5);
    doc.line(15, currentY + 7, 195, currentY + 7);

    autoTable(doc, {
      startY: currentY + 10,
      head: [['Unidad Solicitante', 'Cantidad de Solicitudes']],
      body: summaryData,
      theme: 'grid',
      headStyles: { fillColor: [26, 58, 143], textColor: [255, 255, 255] },
      styles: { fontSize: 9, cellPadding: 4 },
      columnStyles: {
        0: { cellWidth: 120 },
        1: { cellWidth: 60, halign: 'center' }
      }
    });

    currentY = (doc as any).lastAutoTable.finalY + 15;

    doc.setFontSize(12);
    doc.setTextColor(26, 58, 143);
    doc.setFont('helvetica', 'bold');
    const detailsTitle = isPending ? 'DETALLE DE APOYOS EQUIPOS PENDIENTES' : 'DETALLE DE APOYOS EQUIPOS DEVUELTOS';
    doc.text(detailsTitle, 15, currentY);
    doc.line(15, currentY + 2, 195, currentY + 2);

    const detailData = apoyosEquipos.map(a => {
      const equiposStr = (a.items || [])
        .map((i: any) => `• ${i.cantidad}x ${i.equipo}${i.descripcion ? ' (' + i.descripcion + ')' : ''}`)
        .join('\n') || (a.equipo ? `${a.cantidad || 1}x ${a.equipo}` : '-');

      return [
        `#${a.id_apoyo_equipo || a.id}`,
        a.unidad || '',
        equiposStr,
        this.formatDate(a.fecha_inicio),
        this.formatDate(a.fecha_fin),
        a.estado ? a.estado.toUpperCase() : 'PENDIENTE',
        a.observacion || '-'
      ];
    });

    autoTable(doc, {
      startY: currentY + 6,
      head: [['ID', 'Unidad', 'Equipos Solicitados', 'F. Inicio', 'F. Fin', 'Estado', 'Observaciones']],
      body: detailData,
      theme: 'grid',
      headStyles: { fillColor: [26, 58, 143], textColor: [255, 255, 255] },
      styles: { fontSize: 8, cellPadding: 3, valign: 'middle' },
      columnStyles: {
        0: { cellWidth: 12, halign: 'center' },
        1: { cellWidth: 32 },
        2: { cellWidth: 50 },
        3: { cellWidth: 20, halign: 'center' },
        4: { cellWidth: 20, halign: 'center' },
        5: { cellWidth: 20, halign: 'center' },
        6: { cellWidth: 32 }
      }
    });

    const fileName = isPending ? 'Reporte_Apoyos_Equipos_Pendientes.pdf' : 'Reporte_Apoyos_Equipos_Devueltos.pdf';
    doc.save(fileName);
  }

  generateBoletaPresupuestoPDF(equipos: any[], tecnico: string): void {
    const doc = new jsPDF();
    const dateStr = new Date().toLocaleDateString();
    
    // Header Institucional
    let currentY = this.addInstitutionalHeader(doc, 'PRESUPUESTO DE REPARACIÓN');
    
    doc.setFontSize(10);
    doc.setTextColor(100);
    doc.text(`Fecha: ${dateStr}`, 190, 10, { align: 'right' });
    
    const boletaId = equipos[0]?.mantenimiento?.id_boleta || 'Sin Boleta';
    const procedenciaGlobal = equipos[0]?.mantenimiento?.procedencia || 'N/A';
    doc.text(`Boleta Nro: ${boletaId}`, 190, 15, { align: 'right' });
    doc.text(`Unidad: ${procedenciaGlobal}`, 190, 20, { align: 'right' });
    doc.text(`Técnico: ${tecnico}`, 190, 25, { align: 'right' });

    let grandTotal = 0;

    // Iterar sobre cada equipo y renderizar su sección
    equipos.forEach((eq, index) => {
      const mant = eq.mantenimiento;
      const items = eq.budgetItems || [];

      // Si no es el primer equipo y el espacio en la página actual es muy corto, hacemos un page break o separamos con una línea
      if (currentY + 65 > 280) {
        doc.addPage();
        currentY = 20;
      } else if (index > 0) {
        // Dibujar una línea divisoria gruesa entre equipos
        doc.setDrawColor(200);
        doc.setLineWidth(1);
        doc.line(15, currentY + 5, 195, currentY + 5);
        currentY += 12;
      }

      // Título del Equipo
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(11);
      doc.setTextColor(26, 58, 143); // color azul
      const eqTitle = `EQUIPO #${mant.id_mantenimiento}: ${mant.equipo || 'N/A'}${mant.cantidad && mant.cantidad > 1 ? ` (x${mant.cantidad})` : ''}`;
      doc.text(eqTitle, 15, currentY + 5);
      
      doc.setFontSize(10);
      doc.text(`Estado: ${mant.estado || 'Pendiente'}`, 195, currentY + 5, { align: 'right' });

      doc.setFont('helvetica', 'normal');
      doc.setTextColor(0);
      doc.text(`Marca/Modelo: ${mant.marca || '-'}`, 15, currentY + 12);
      doc.text(`Nro. Serie: ${mant.nro_serie || '-'}`, 80, currentY + 12);
      doc.text(`Unidad: ${mant.procedencia || procedenciaGlobal}`, 140, currentY + 12);

      // Detalles / Observaciones
      let repairText = '';
      if (mant.desc_inicial) {
        repairText += `Falla Reportada: ${mant.desc_inicial}\n`;
      }
      if (mant.desc_final) {
        repairText += `Trabajo a Realizar: ${mant.desc_final}`;
      }
      if (!repairText) {
        repairText = 'Sin observaciones adicionales.';
      }

      doc.setFont('helvetica', 'normal');
      const splitDesc = doc.splitTextToSize(repairText, 180);
      doc.text(splitDesc, 15, currentY + 18);

      const descHeight = splitDesc.length * 5;
      currentY = currentY + 22 + descHeight;

      // Repuestos de este equipo
      const tableData = items.map((item: any) => {
        const mon = item.moneda || '$U';
        return [
          item.nombre,
          item.descripcion || '-',
          item.cantidad || 1,
          `${mon} ${item.costo_unitario?.toLocaleString()}`,
          `${mon} ${((item.cantidad || 1) * (item.costo_unitario || 0)).toLocaleString()}`
        ];
      });

      const eqTotalStr = this.formatMultiCurrencyTotal(items);

      if (items.length > 0) {
        autoTable(doc, {
          startY: currentY,
          head: [['Repuesto', 'Descripción', 'Cant.', 'Precio Unit.', 'Subtotal']],
          body: tableData,
          theme: 'grid',
          headStyles: { fillColor: [50, 75, 140], textColor: [255, 255, 255] },
          styles: { fontSize: 8.5, cellPadding: 3 },
          columnStyles: {
            2: { halign: 'center' },
            3: { halign: 'right' },
            4: { halign: 'right' }
          }
        });

        currentY = (doc as any).lastAutoTable.finalY + 6;
      } else {
        doc.setFont('helvetica', 'italic');
        doc.setFontSize(9);
        doc.text('No se utilizaron repuestos para este equipo.', 15, currentY);
        currentY += 8;
      }

      doc.setFont('helvetica', 'bold');
      doc.setFontSize(10);
      doc.text(`Subtotal Equipo #${mant.id_mantenimiento}: ${eqTotalStr}`, 195, currentY, { align: 'right' });
      currentY += 8;
    });

    // Suma Total al final
    if (currentY + 40 > 280) {
      doc.addPage();
      currentY = 20;
    } else {
      currentY += 10;
    }

    // Calcular grandTotal desglosado para todos los repuestos de todos los equipos seleccionados
    const allItems = equipos.flatMap(e => e.budgetItems || []);
    const grandTotalStr = this.formatMultiCurrencyTotal(allItems);

    // Caja de total (Sin fondo)
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(12);
    doc.setTextColor(0);
    doc.text(`COSTO TOTAL DEL PRESUPUESTO: ${grandTotalStr}`, 15, currentY + 8);

    // Firmas
    const pageHeight = doc.internal.pageSize.height;
    doc.setFontSize(10);
    doc.line(75, pageHeight - 30, 135, pageHeight - 30);
    doc.text('Firma Responsable Técnico', 105, pageHeight - 25, { align: 'center' });
    doc.text(tecnico, 105, pageHeight - 20, { align: 'center' });

    const fileName = `Presupuesto_Boleta_${boletaId}.pdf`;
    doc.save(fileName);
  }
}

